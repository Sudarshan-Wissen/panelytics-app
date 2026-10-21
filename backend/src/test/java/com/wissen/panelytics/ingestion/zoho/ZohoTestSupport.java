package com.wissen.panelytics.ingestion.zoho;

import okhttp3.mockwebserver.MockResponse;
import okhttp3.mockwebserver.MockWebServer;
import okhttp3.mockwebserver.RecordedRequest;
import org.springframework.web.reactive.function.client.WebClient;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

/**
 * Zoho client + token provider talking to a local {@link MockWebServer} that stands in for
 * both Zoho hosts, so no test touches the network. Responses are queued with the
 * {@code enqueue*} helpers and requests read back in order with {@link #takeRequest()}.
 * All credentials and tokens here are obvious placeholders.
 */
public final class ZohoTestSupport implements AutoCloseable {

    public static final String CLIENT_ID = "test-client-id";
    public static final String CLIENT_SECRET = "test-client-secret";
    public static final String REFRESH_TOKEN = "test-refresh-token";
    public static final String TOKEN_PATH = "/oauth/v2/token";

    public final MockWebServer server = new MockWebServer();
    public final MutableClock clock = new MutableClock(Instant.parse("2026-10-19T00:00:00Z"));
    public final List<Duration> sleeps = new ArrayList<>();
    public final ZohoProperties properties;
    public final ZohoTokenProvider tokenProvider;
    public final ZohoRecruitClient client;

    public ZohoTestSupport() {
        this(CLIENT_ID, CLIENT_SECRET, REFRESH_TOKEN, 10, Duration.ofSeconds(5));
    }

    public ZohoTestSupport(String clientId, String clientSecret, String refreshToken, int emailBatchSize,
                           Duration readTimeout) {
        try {
            server.start();
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        String baseUrl = server.url("/").toString().replaceAll("/$", "");
        this.properties = new ZohoProperties(clientId, clientSecret, refreshToken, baseUrl, baseUrl,
                Duration.ofSeconds(5), readTimeout, 200, emailBatchSize, 2, Duration.ofSeconds(60));
        WebClient webClient = ZohoWebClientFactory.create(WebClient.builder(), properties);
        this.tokenProvider = new ZohoTokenProvider(webClient, properties, clock);
        this.client = new ZohoRecruitClient(webClient, tokenProvider, properties, sleeps::add);
    }

    @Override
    public void close() throws IOException {
        server.shutdown();
    }

    // --- responses -------------------------------------------------------------------------

    public void enqueueToken(String accessToken, long expiresIn) {
        enqueueJson(200, "{\"access_token\":\"" + accessToken + "\",\"expires_in\":" + expiresIn
                + ",\"api_domain\":\"https://www.zohoapis.in\",\"token_type\":\"Bearer\"}");
    }

    /** A search page; each record is {id, email, status, time-or-null}. */
    public void enqueuePage(boolean moreRecords, String[]... records) {
        StringBuilder sb = new StringBuilder("{\"data\":[");
        for (int i = 0; i < records.length; i++) {
            String[] r = records[i];
            if (i > 0) sb.append(',');
            sb.append("{\"id\":\"").append(r[0]).append("\",\"Email\":\"").append(r[1])
                    .append("\",\"Application_Status\":\"").append(r[2]).append("\",\"Status_Updated_Time\":")
                    .append(r[3] == null ? "null" : "\"" + r[3] + "\"").append('}');
        }
        sb.append("],\"info\":{\"per_page\":200,\"count\":").append(records.length)
                .append(",\"more_records\":").append(moreRecords).append("}}");
        enqueueJson(200, sb.toString());
    }

    public void enqueueJson(int status, String body) {
        server.enqueue(new MockResponse().setResponseCode(status)
                .setHeader("Content-Type", "application/json").setBody(body));
    }

    public void enqueueStatus(int status) {
        server.enqueue(new MockResponse().setResponseCode(status));
    }

    // --- requests --------------------------------------------------------------------------

    public RecordedRequest takeRequest() throws InterruptedException {
        RecordedRequest request = server.takeRequest(5, TimeUnit.SECONDS);
        assertNotNull(request, "expected another request to the mock Zoho server");
        return request;
    }

    public RecordedRequest takeTokenRequest() throws InterruptedException {
        RecordedRequest request = takeRequest();
        assertEquals("POST", request.getMethod());
        assertEquals(TOKEN_PATH, request.getRequestUrl().encodedPath());
        return request;
    }

    public RecordedRequest takeSearchRequest() throws InterruptedException {
        RecordedRequest request = takeRequest();
        assertEquals("GET", request.getMethod());
        assertEquals(ZohoRecruitClient.SEARCH_PATH, request.getRequestUrl().encodedPath());
        return request;
    }

    public void assertRequestCount(int expected) {
        assertEquals(expected, server.getRequestCount());
    }

    /** A decoded query parameter. */
    public static String queryParam(RecordedRequest request, String name) {
        return request.getRequestUrl().queryParameter(name);
    }

    public static Map<String, String> formData(RecordedRequest request) {
        Map<String, String> form = new HashMap<>();
        for (String pair : request.getBody().readUtf8().split("&")) {
            String[] kv = pair.split("=", 2);
            form.put(URLDecoder.decode(kv[0], StandardCharsets.UTF_8),
                    kv.length > 1 ? URLDecoder.decode(kv[1], StandardCharsets.UTF_8) : "");
        }
        return form;
    }

    public static final class MutableClock extends Clock {
        private Instant now;

        MutableClock(Instant now) {
            this.now = now;
        }

        public void advance(Duration d) {
            now = now.plus(d);
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }
}
