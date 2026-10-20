package com.wissen.panelytics.ingestion.zoho;

import com.fasterxml.jackson.databind.JsonNode;
import com.wissen.panelytics.ingestion.IngestionException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpHeaders;
import org.springframework.web.reactive.function.client.WebClient;
import org.springframework.web.util.UriComponentsBuilder;

import java.net.URI;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Objects;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;

/**
 * Calls Zoho Recruit's Applications search API —
 * {@code GET {recruit}/recruit/v2/Applications/search?criteria=Email:in:{emails}&fields=...}
 * — for a set of candidate emails, following {@code info.more_records} pagination. Emails go
 * in batches of {@link ZohoProperties#emailBatchSize()}, up to {@code MAX_PARALLEL_BATCHES}
 * batches at a time; the token provider is shared and thread-safe.
 *
 * <p>Failure handling: a 401 drops the cached token and retries the request once with a
 * fresh one; a 429 waits (Retry-After, else 1s/2s/4s…) and retries up to
 * {@link ZohoProperties#maxRateLimitRetries()} times; anything else non-2xx, a timeout, or a
 * malformed body fails the whole run with an {@link IngestionException}. 204 No Content is
 * Zoho's "no matches" and yields no records.
 *
 * <p>Logs counts and statuses only — never candidate emails, tokens or URLs.
 */
public class ZohoRecruitClient {

    public static final String SEARCH_PATH = "/recruit/v2/Applications/search";
    static final String FIELDS = "Email,Application_Status,Status_Updated_Time";

    private static final Logger log = LoggerFactory.getLogger(ZohoRecruitClient.class);
    private static final Duration MAX_RATE_LIMIT_WAIT = Duration.ofSeconds(60);
    /** Email batches searched at once — kept low so parallel requests don't trip Zoho's rate limit. */
    private static final int MAX_PARALLEL_BATCHES = 5;

    /** Seam so tests don't actually sleep on 429 back-off. */
    @FunctionalInterface
    public interface Sleeper {
        void sleep(Duration duration) throws InterruptedException;
    }

    private final WebClient webClient;
    private final ZohoTokenProvider tokenProvider;
    private final ZohoProperties properties;
    private final Sleeper sleeper;

    public ZohoRecruitClient(WebClient webClient, ZohoTokenProvider tokenProvider, ZohoProperties properties,
                             Sleeper sleeper) {
        this.webClient = webClient;
        this.tokenProvider = tokenProvider;
        this.properties = properties;
        this.sleeper = sleeper;
    }

    /** Every application for {@code emails} (lowercased and de-duplicated before querying). */
    public List<ZohoApplication> searchApplicationsByEmail(Collection<String> emails) throws IngestionException {
        List<String> distinct = new ArrayList<>(new LinkedHashSet<>(emails.stream()
                .filter(Objects::nonNull)
                .map(e -> e.trim().toLowerCase(Locale.ROOT))
                .filter(e -> !e.isEmpty())
                .toList()));

        int batchSize = Math.max(1, properties.emailBatchSize());
        List<List<String>> batches = new ArrayList<>();
        for (int i = 0; i < distinct.size(); i += batchSize) {
            batches.add(distinct.subList(i, Math.min(i + batchSize, distinct.size())));
        }
        if (batches.isEmpty()) return new ArrayList<>();

        long started = System.currentTimeMillis();
        int threads = Math.min(MAX_PARALLEL_BATCHES, batches.size());
        log.info("Zoho Recruit search started: {} emails in {} batches of up to {}, {} in parallel",
                distinct.size(), batches.size(), batchSize, threads);

        List<ZohoApplication> applications = new ArrayList<>();
        try (ExecutorService pool = Executors.newFixedThreadPool(threads)) {
            List<Future<List<ZohoApplication>>> results = new ArrayList<>();
            for (int b = 0; b < batches.size(); b++) {
                List<String> batch = batches.get(b);
                int batchNo = b + 1;
                results.add(pool.submit(() -> fetchBatch(batch, batchNo, batches.size())));
            }
            // Collected in batch order, so the result order doesn't depend on which batch finished first.
            for (Future<List<ZohoApplication>> result : results) {
                try {
                    applications.addAll(result.get());
                } catch (ExecutionException e) {
                    pool.shutdownNow(); // stop the remaining batches — one failure fails the search
                    if (e.getCause() instanceof IngestionException ie) throw ie;
                    throw new IngestionException("Zoho Recruit search failed: " + e.getCause().getClass().getSimpleName(),
                            e.getCause());
                } catch (InterruptedException e) {
                    pool.shutdownNow();
                    Thread.currentThread().interrupt();
                    throw new IngestionException("Interrupted while searching Zoho Recruit", e);
                }
            }
        }
        log.info("Zoho Recruit search finished in {} ms: {} applications for {} emails",
                System.currentTimeMillis() - started, applications.size(), distinct.size());
        return applications;
    }

    /** One email batch, following {@code more_records} through every page. */
    private List<ZohoApplication> fetchBatch(List<String> batch, int batchNo, int batches) throws IngestionException {
        List<ZohoApplication> applications = new ArrayList<>();
        String criteria = "Email:in:" + String.join(",", batch);
        int page = 1;
        boolean moreRecords;
        do {
            JsonNode body = get(searchUri(criteria, page));
            if (body == null) { // 204: no matches
                log.debug("Zoho search batch {}/{} page {}: no matches", batchNo, batches, page);
                break;
            }
            int before = applications.size();
            moreRecords = readPage(body, applications);
            log.debug("Zoho search batch {}/{} page {}: {} records, more_records={}",
                    batchNo, batches, page, applications.size() - before, moreRecords);
            if (moreRecords && applications.size() == before) {
                throw new IngestionException("Malformed Zoho Recruit response: more_records is true on an empty page");
            }
            page++;
        } while (moreRecords);
        return applications;
    }

    private URI searchUri(String criteria, int page) {
        return UriComponentsBuilder.fromHttpUrl(properties.recruitBaseUrl())
                .path(SEARCH_PATH)
                .queryParam("criteria", "{criteria}")
                .queryParam("fields", "{fields}")
                .queryParam("page", page)
                .queryParam("per_page", properties.pageSize())
                .encode()
                .buildAndExpand(criteria, FIELDS)
                .toUri();
    }

    /** The parsed body, or null for 204 No Content. */
    private JsonNode get(URI uri) throws IngestionException {
        boolean retriedAfter401 = false;
        int rateLimitRetries = 0;
        while (true) {
            String token = tokenProvider.getAccessToken();
            ZohoHttp.Response response = ZohoHttp.exchange(webClient.get()
                    .uri(uri)
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + token), "Zoho Recruit request");

            int status = response.status();
            log.debug("Zoho Recruit search request -> HTTP {} ({} bytes)", status,
                    response.body() == null ? 0 : response.body().length);
            if (status == 401) {
                if (retriedAfter401) {
                    throw new IngestionException("Zoho Recruit authentication failed: access token rejected after refresh (HTTP 401)"
                            + ZohoHttp.errorCodeSuffix(response.body()));
                }
                log.warn("Zoho Recruit rejected the access token (HTTP 401); refreshing and retrying once");
                tokenProvider.invalidate(token);
                retriedAfter401 = true;
                continue;
            }
            if (status == 429) {
                if (rateLimitRetries >= properties.maxRateLimitRetries()) {
                    throw new IngestionException("Zoho Recruit rate limit exceeded (HTTP 429) after "
                            + rateLimitRetries + " retries");
                }
                Duration wait = backoff(response.retryAfter(), rateLimitRetries);
                rateLimitRetries++;
                log.warn("Zoho Recruit rate limited the request (HTTP 429); retry {}/{} in {}s",
                        rateLimitRetries, properties.maxRateLimitRetries(), wait.toSeconds());
                pause(wait);
                continue;
            }
            if (status == 204 || (response.isSuccess() && !response.hasBody())) {
                return null;
            }
            if (!response.isSuccess()) {
                log.warn("Zoho Recruit search failed: HTTP {}{}", status, ZohoHttp.errorCodeSuffix(response.body()));
                throw new IngestionException("Zoho Recruit API error (HTTP " + status + ")"
                        + ZohoHttp.errorCodeSuffix(response.body()));
            }
            return ZohoHttp.parse(response.body(), "Zoho Recruit response");
        }
    }

    /** Appends this page's records; returns {@code info.more_records}. */
    private static boolean readPage(JsonNode body, List<ZohoApplication> into) throws IngestionException {
        JsonNode data = body.get("data");
        if (data == null || !data.isArray()) {
            throw new IngestionException("Malformed Zoho Recruit response: missing data array");
        }
        for (JsonNode record : data) {
            if (!record.isObject()) {
                throw new IngestionException("Malformed Zoho Recruit response: data entry is not an object");
            }
            into.add(new ZohoApplication(
                    ZohoHttp.text(record, "id"),
                    ZohoHttp.text(record, "Email"),
                    ZohoHttp.text(record, "Application_Status"),
                    parseTime(ZohoHttp.text(record, "Status_Updated_Time"))));
        }
        JsonNode info = body.get("info");
        JsonNode more = info == null ? null : info.get("more_records");
        return more != null && more.asBoolean(false);
    }

    /** Zoho sends ISO-8601 with offset, e.g. "2026-10-01T10:15:30+05:30"; anything else reads as null. */
    private static OffsetDateTime parseTime(String raw) {
        if (raw == null) return null;
        try {
            return OffsetDateTime.parse(raw.trim());
        } catch (DateTimeParseException e) {
            return null;
        }
    }

    private static Duration backoff(String retryAfter, int attempt) {
        Duration wait = null;
        if (retryAfter != null) {
            try {
                wait = Duration.ofSeconds(Long.parseLong(retryAfter.trim()));
            } catch (NumberFormatException ignored) {
                // HTTP-date form or garbage — fall back to exponential back-off
            }
        }
        if (wait == null || wait.isNegative()) {
            wait = Duration.ofSeconds(1L << Math.min(attempt, 5));
        }
        return wait.compareTo(MAX_RATE_LIMIT_WAIT) > 0 ? MAX_RATE_LIMIT_WAIT : wait;
    }

    private void pause(Duration duration) throws IngestionException {
        try {
            sleeper.sleep(duration);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IngestionException("Interrupted while waiting out a Zoho Recruit rate limit", e);
        }
    }
}
