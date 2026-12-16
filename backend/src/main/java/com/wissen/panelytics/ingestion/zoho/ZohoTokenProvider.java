package com.wissen.panelytics.ingestion.zoho;

import com.fasterxml.jackson.databind.JsonNode;
import com.wissen.panelytics.ingestion.IngestionException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.MediaType;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.web.reactive.function.BodyInserters;
import org.springframework.web.reactive.function.client.WebClient;

import java.time.Clock;
import java.time.Instant;

/**
 * Zoho OAuth access tokens via the refresh-token grant
 * ({@code POST {accounts}/oauth/v2/token}). One token is cached until {@code expires_in}
 * minus {@link ZohoProperties#tokenRefreshSkew()}, then refreshed on the next request;
 * {@link #invalidate} drops it early when Zoho answers 401. Thread-safe.
 *
 * <p>Neither the credentials nor the token ever appear in a log line or exception message.
 */
public class ZohoTokenProvider {

    private static final Logger log = LoggerFactory.getLogger(ZohoTokenProvider.class);

    private final WebClient webClient;
    private final ZohoProperties properties;
    private final Clock clock;

    private String accessToken;
    private Instant refreshAt;

    public ZohoTokenProvider(WebClient webClient, ZohoProperties properties, Clock clock) {
        this.webClient = webClient;
        this.properties = properties;
        this.clock = clock;
    }

    public synchronized String getAccessToken() throws IngestionException {
        if (accessToken != null && clock.instant().isBefore(refreshAt)) {
            return accessToken;
        }
        return refresh();
    }

    /**
     * Drops the cached token if it is still {@code rejectedToken}, so the next
     * {@link #getAccessToken()} refreshes. A token another caller already replaced is left alone.
     */
    public synchronized void invalidate(String rejectedToken) {
        if (rejectedToken != null && rejectedToken.equals(accessToken)) {
            log.debug("Discarding the cached Zoho access token after a 401");
            accessToken = null;
            refreshAt = null;
        }
    }

    private String refresh() throws IngestionException {
        if (!properties.hasCredentials()) {
            throw new IngestionException("Zoho credentials are not configured: set ZOHO_CLIENT_ID, "
                    + "ZOHO_CLIENT_SECRET and ZOHO_REFRESH_TOKEN");
        }

        MultiValueMap<String, String> form = new LinkedMultiValueMap<>();
        form.add("grant_type", "refresh_token");
        form.add("refresh_token", properties.refreshToken());
        form.add("client_id", properties.clientId());
        form.add("client_secret", properties.clientSecret());

        log.debug("Requesting a new Zoho access token");
        ZohoHttp.Response response = ZohoHttp.exchange(webClient.post()
                .uri(properties.accountsBaseUrl() + "/oauth/v2/token")
                .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                .body(BodyInserters.fromFormData(form)), "Zoho token request");

        if (response.status() == 429) {
            throw new IngestionException("Zoho token request was rate limited (HTTP 429)");
        }
        if (response.status() == 400 || response.status() == 401) {
            throw new IngestionException("Zoho authentication failed (HTTP " + response.status() + ")"
                    + ZohoHttp.errorCodeSuffix(response.body()));
        }
        if (!response.isSuccess()) {
            throw new IngestionException("Zoho token request failed (HTTP " + response.status() + ")"
                    + ZohoHttp.errorCodeSuffix(response.body()));
        }

        JsonNode body = ZohoHttp.parse(response.body(), "Zoho token response");
        // Zoho reports a bad refresh token / client as HTTP 200 with {"error": "..."}.
        if (ZohoHttp.text(body, "error") != null) {
            throw new IngestionException("Zoho authentication failed" + ZohoHttp.errorCodeSuffix(response.body()));
        }
        String token = ZohoHttp.text(body, "access_token");
        JsonNode expiresIn = body.get("expires_in");
        if (token == null || expiresIn == null || !expiresIn.canConvertToLong() || expiresIn.asLong() <= 0) {
            throw new IngestionException("Malformed Zoho token response: missing access_token or expires_in");
        }

        accessToken = token;
        refreshAt = clock.instant().plusSeconds(expiresIn.asLong()).minus(properties.tokenRefreshSkew());
        log.info("Obtained a Zoho access token, valid for {}s", expiresIn.asLong());
        return accessToken;
    }
}
