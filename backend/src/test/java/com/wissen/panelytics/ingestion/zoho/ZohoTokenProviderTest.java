package com.wissen.panelytics.ingestion.zoho;

import com.wissen.panelytics.ingestion.IngestionException;
import okhttp3.mockwebserver.MockResponse;
import okhttp3.mockwebserver.RecordedRequest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.util.Map;
import java.util.concurrent.TimeUnit;

import static com.wissen.panelytics.ingestion.zoho.ZohoTestSupport.CLIENT_ID;
import static com.wissen.panelytics.ingestion.zoho.ZohoTestSupport.CLIENT_SECRET;
import static com.wissen.panelytics.ingestion.zoho.ZohoTestSupport.REFRESH_TOKEN;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ZohoTokenProviderTest {

    private final ZohoTestSupport zoho = new ZohoTestSupport();

    @AfterEach
    void tearDown() throws Exception {
        zoho.close();
    }

    @Test
    void refreshesWithTheRefreshTokenGrant() throws Exception {
        zoho.enqueueToken("token-1", 3600);

        assertEquals("token-1", zoho.tokenProvider.getAccessToken());

        RecordedRequest request = zoho.takeTokenRequest();
        assertTrue(request.getHeader("Content-Type").startsWith("application/x-www-form-urlencoded"));
        assertEquals(Map.of(
                "grant_type", "refresh_token",
                "refresh_token", REFRESH_TOKEN,
                "client_id", CLIENT_ID,
                "client_secret", CLIENT_SECRET), ZohoTestSupport.formData(request));
    }

    @Test
    void cachesTheTokenUntilShortlyBeforeExpiryThenRefreshes() throws Exception {
        zoho.enqueueToken("token-1", 3600);
        zoho.enqueueToken("token-2", 3600);

        assertEquals("token-1", zoho.tokenProvider.getAccessToken());
        zoho.clock.advance(Duration.ofSeconds(3539)); // still 61s left — outside the 60s skew
        assertEquals("token-1", zoho.tokenProvider.getAccessToken());
        zoho.assertRequestCount(1);
        zoho.clock.advance(Duration.ofSeconds(1)); // 60s left — inside the skew
        assertEquals("token-2", zoho.tokenProvider.getAccessToken());
        zoho.assertRequestCount(2);
    }

    @Test
    void invalidateDropsOnlyTheRejectedToken() throws Exception {
        zoho.enqueueToken("token-1", 3600);
        zoho.enqueueToken("token-2", 3600);

        assertEquals("token-1", zoho.tokenProvider.getAccessToken());
        zoho.tokenProvider.invalidate("some-older-token");
        assertEquals("token-1", zoho.tokenProvider.getAccessToken());
        zoho.tokenProvider.invalidate("token-1");
        assertEquals("token-2", zoho.tokenProvider.getAccessToken());
        zoho.assertRequestCount(2);
    }

    @Test
    void failsWithoutCallingZohoWhenCredentialsAreMissing() throws Exception {
        try (ZohoTestSupport noSecret = new ZohoTestSupport(CLIENT_ID, "", REFRESH_TOKEN, 10, Duration.ofSeconds(5))) {
            IngestionException e = assertThrows(IngestionException.class, noSecret.tokenProvider::getAccessToken);
            assertTrue(e.getMessage().contains("not configured"));
            noSecret.assertRequestCount(0);
        }
    }

    @Test
    void zohoErrorBodyOnHttp200IsAnAuthFailureThatNeverEchoesCredentials() {
        zoho.enqueueJson(200, "{\"error\":\"invalid_code\"}");

        IngestionException e = assertThrows(IngestionException.class, zoho.tokenProvider::getAccessToken);
        assertEquals("Zoho authentication failed (invalid_code)", e.getMessage());
        assertNoSecrets(e.getMessage());
    }

    @Test
    void http400IsAnAuthFailure() {
        zoho.enqueueJson(400, "{\"error\":\"invalid_client\"}");

        IngestionException e = assertThrows(IngestionException.class, zoho.tokenProvider::getAccessToken);
        assertEquals("Zoho authentication failed (HTTP 400) (invalid_client)", e.getMessage());
    }

    @Test
    void malformedTokenResponseFails() {
        zoho.enqueueJson(200, "{\"access_token\":\"token-1\"}");

        IngestionException e = assertThrows(IngestionException.class, zoho.tokenProvider::getAccessToken);
        assertTrue(e.getMessage().startsWith("Malformed Zoho token response"));
    }

    @Test
    void timeoutFails() throws Exception {
        try (ZohoTestSupport slow = new ZohoTestSupport(CLIENT_ID, CLIENT_SECRET, REFRESH_TOKEN, 10, Duration.ofMillis(300))) {
            slow.server.enqueue(new MockResponse().setHeadersDelay(3, TimeUnit.SECONDS).setBody("{}"));

            IngestionException e = assertThrows(IngestionException.class, slow.tokenProvider::getAccessToken);
            assertEquals("Zoho token request failed: server unreachable or timed out", e.getMessage());
        }
    }

    @Test
    void propertiesToStringRedactsCredentials() {
        String s = zoho.properties.toString();
        assertNoSecrets(s);
        assertTrue(s.contains("credentialsConfigured=true"));
    }

    private static void assertNoSecrets(String s) {
        assertFalse(s.contains(CLIENT_ID));
        assertFalse(s.contains(CLIENT_SECRET));
        assertFalse(s.contains(REFRESH_TOKEN));
    }
}
