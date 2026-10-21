package com.wissen.panelytics.ingestion.zoho;

import com.wissen.panelytics.ingestion.IngestionException;
import okhttp3.mockwebserver.Dispatcher;
import okhttp3.mockwebserver.MockResponse;
import okhttp3.mockwebserver.RecordedRequest;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Set;
import java.util.concurrent.TimeUnit;

import static com.wissen.panelytics.ingestion.zoho.ZohoTestSupport.CLIENT_ID;
import static com.wissen.panelytics.ingestion.zoho.ZohoTestSupport.CLIENT_SECRET;
import static com.wissen.panelytics.ingestion.zoho.ZohoTestSupport.REFRESH_TOKEN;
import static com.wissen.panelytics.ingestion.zoho.ZohoTestSupport.queryParam;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ZohoRecruitClientTest {

    private static final String A = "candidate.a@example.com";
    private static final String B = "candidate.b@example.com";

    private final ZohoTestSupport zoho = new ZohoTestSupport();

    @BeforeEach
    void setUp() {
        zoho.enqueueToken("token-1", 3600);
    }

    @AfterEach
    void tearDown() throws Exception {
        zoho.close();
    }

    @Test
    void searchesByEmailWithBearerTokenAndRequestedFields() throws Exception {
        zoho.enqueuePage(false, new String[]{"1001", A, "TechED Select", "2026-10-01T10:15:30+05:30"});

        List<ZohoApplication> apps = zoho.client.searchApplicationsByEmail(List.of(" Candidate.A@Example.com "));

        zoho.takeTokenRequest();
        RecordedRequest search = zoho.takeSearchRequest();
        assertEquals("Bearer token-1", search.getHeader("Authorization"));
        assertEquals("Email:in:" + A, queryParam(search, "criteria"));
        assertEquals("Email,Application_Status,Status_Updated_Time", queryParam(search, "fields"));
        assertEquals("1", queryParam(search, "page"));
        assertEquals(List.of(new ZohoApplication("1001", A, "TechED Select",
                OffsetDateTime.parse("2026-10-01T10:15:30+05:30"))), apps);
    }

    @Test
    void returnsEveryApplicationForAnEmail() throws Exception {
        zoho.enqueuePage(false,
                new String[]{"1001", A, "TechEd Reject", "2026-09-01T09:00:00+05:30"},
                new String[]{"1002", A, "TechED Select", "2026-10-01T09:00:00+05:30"});

        List<ZohoApplication> apps = zoho.client.searchApplicationsByEmail(List.of(A));

        assertEquals(List.of("1001", "1002"), apps.stream().map(ZohoApplication::id).toList());
    }

    @Test
    void nullOrUnparseableStatusUpdatedTimeReadsAsNull() throws Exception {
        zoho.enqueuePage(false,
                new String[]{"1001", A, "TechED Select", null},
                new String[]{"1002", B, "TechED Select", "not-a-date"});

        List<ZohoApplication> apps = zoho.client.searchApplicationsByEmail(List.of(A, B));

        assertNull(apps.get(0).statusUpdatedTime());
        assertNull(apps.get(1).statusUpdatedTime());
    }

    @Test
    void followsMoreRecordsAcrossPagesReusingTheCachedToken() throws Exception {
        zoho.enqueuePage(true, new String[]{"1001", A, "TechED Select", null});
        zoho.enqueuePage(false, new String[]{"1002", B, "TechEd Reject", null});

        List<ZohoApplication> apps = zoho.client.searchApplicationsByEmail(List.of(A, B));

        zoho.takeTokenRequest();
        assertEquals("1", queryParam(zoho.takeSearchRequest(), "page"));
        assertEquals("2", queryParam(zoho.takeSearchRequest(), "page"));
        zoho.assertRequestCount(3); // exactly one token request
        assertEquals(List.of("1001", "1002"), apps.stream().map(ZohoApplication::id).toList());
    }

    @Test
    void batchesEmailsIntoTheInCriteria() throws Exception {
        try (ZohoTestSupport small = new ZohoTestSupport(CLIENT_ID, CLIENT_SECRET, REFRESH_TOKEN, 2, Duration.ofSeconds(5))) {
            small.enqueueToken("token-1", 3600);
            small.enqueueStatus(204);
            small.enqueueStatus(204);

            List<ZohoApplication> apps = small.client.searchApplicationsByEmail(List.of(A, B, A, "c+tag@example.com"));

            small.takeTokenRequest();
            // Batches run in parallel, so their requests may arrive in either order.
            assertEquals(Set.of("Email:in:" + A + "," + B, "Email:in:c+tag@example.com"),
                    Set.of(queryParam(small.takeSearchRequest(), "criteria"),
                            queryParam(small.takeSearchRequest(), "criteria")));
            assertTrue(apps.isEmpty());
        }
    }

    @Test
    void parallelBatchesReturnResultsInBatchOrderWithOneTokenRequest() throws Exception {
        List<String> emails = List.of("c1@example.com", "c2@example.com", "c3@example.com", "c4@example.com",
                "c5@example.com", "c6@example.com", "c7@example.com");
        try (ZohoTestSupport one = new ZohoTestSupport(CLIENT_ID, CLIENT_SECRET, REFRESH_TOKEN, 1, Duration.ofSeconds(5))) {
            one.server.setDispatcher(byEmail(null));

            List<ZohoApplication> apps = one.client.searchApplicationsByEmail(emails);

            assertEquals(emails, apps.stream().map(ZohoApplication::email).toList());
            assertEquals(1 + emails.size(), one.server.getRequestCount()); // token fetched once, shared by all batches
        }
    }

    @Test
    void aFailingBatchFailsTheWholeParallelSearch() throws Exception {
        try (ZohoTestSupport one = new ZohoTestSupport(CLIENT_ID, CLIENT_SECRET, REFRESH_TOKEN, 1, Duration.ofSeconds(5))) {
            one.server.setDispatcher(byEmail("c2@example.com"));

            IngestionException e = assertThrows(IngestionException.class, () -> one.client.searchApplicationsByEmail(
                    List.of("c1@example.com", "c2@example.com", "c3@example.com")));

            assertEquals("Zoho Recruit API error (HTTP 500) (INTERNAL_ERROR)", e.getMessage());
        }
    }

    /** Answers by request, not arrival order: a token, or one Select record for the batch's single email. */
    private static Dispatcher byEmail(String failingEmail) {
        return new Dispatcher() {
            @Override
            public MockResponse dispatch(RecordedRequest request) {
                if (request.getRequestUrl().encodedPath().equals(ZohoTestSupport.TOKEN_PATH)) {
                    return json(200, "{\"access_token\":\"token-1\",\"expires_in\":3600}");
                }
                String email = queryParam(request, "criteria").substring("Email:in:".length());
                if (email.equals(failingEmail)) {
                    return json(500, "{\"code\":\"INTERNAL_ERROR\"}");
                }
                return json(200, "{\"data\":[{\"id\":\"" + email + "\",\"Email\":\"" + email
                        + "\",\"Application_Status\":\"TechED Select\",\"Status_Updated_Time\":null}],"
                        + "\"info\":{\"more_records\":false}}");
            }
        };
    }

    private static MockResponse json(int status, String body) {
        return new MockResponse().setResponseCode(status).setHeader("Content-Type", "application/json").setBody(body);
    }

    @Test
    void a401RefreshesTheTokenAndRetriesOnce() throws Exception {
        zoho.enqueueStatus(401);
        zoho.enqueueToken("token-2", 3600);
        zoho.enqueuePage(false, new String[]{"1001", A, "TechED Select", null});

        List<ZohoApplication> apps = zoho.client.searchApplicationsByEmail(List.of(A));

        zoho.takeTokenRequest();
        assertEquals("Bearer token-1", zoho.takeSearchRequest().getHeader("Authorization"));
        zoho.takeTokenRequest();
        assertEquals("Bearer token-2", zoho.takeSearchRequest().getHeader("Authorization"));
        assertEquals(1, apps.size());
    }

    @Test
    void aSecond401FailsInsteadOfLooping() {
        zoho.enqueueStatus(401);
        zoho.enqueueToken("token-2", 3600);
        zoho.enqueueJson(401, "{\"code\":\"INVALID_TOKEN\",\"status\":\"error\"}");

        IngestionException e = assertThrows(IngestionException.class, () -> zoho.client.searchApplicationsByEmail(List.of(A)));

        zoho.assertRequestCount(4);
        assertTrue(e.getMessage().contains("HTTP 401"));
        assertTrue(e.getMessage().contains("(INVALID_TOKEN)"));
        assertFalse(e.getMessage().contains("token-2"));
    }

    @Test
    void a429WaitsForRetryAfterThenRetries() throws Exception {
        zoho.server.enqueue(new MockResponse().setResponseCode(429).setHeader("Retry-After", "3"));
        zoho.enqueueStatus(429);
        zoho.enqueuePage(false, new String[]{"1001", A, "TechED Select", null});

        List<ZohoApplication> apps = zoho.client.searchApplicationsByEmail(List.of(A));

        assertEquals(1, apps.size());
        assertEquals(List.of(Duration.ofSeconds(3), Duration.ofSeconds(2)), zoho.sleeps);
    }

    @Test
    void persistent429FailsAfterTheConfiguredRetries() {
        for (int i = 0; i < 3; i++) {
            zoho.enqueueStatus(429);
        }

        IngestionException e = assertThrows(IngestionException.class, () -> zoho.client.searchApplicationsByEmail(List.of(A)));

        zoho.assertRequestCount(4);
        assertTrue(e.getMessage().contains("rate limit"));
        assertEquals(2, zoho.sleeps.size());
    }

    @Test
    void serverErrorFailsWithZohoErrorCode() {
        zoho.enqueueJson(500, "{\"code\":\"INTERNAL_ERROR\",\"status\":\"error\"}");

        IngestionException e = assertThrows(IngestionException.class, () -> zoho.client.searchApplicationsByEmail(List.of(A)));

        assertEquals("Zoho Recruit API error (HTTP 500) (INTERNAL_ERROR)", e.getMessage());
    }

    @Test
    void timeoutFailsWithoutLeakingTheRequestUrl() throws Exception {
        try (ZohoTestSupport slow = new ZohoTestSupport(CLIENT_ID, CLIENT_SECRET, REFRESH_TOKEN, 10, Duration.ofMillis(300))) {
            slow.enqueueToken("token-1", 3600);
            slow.server.enqueue(new MockResponse().setHeadersDelay(3, TimeUnit.SECONDS).setBody("{}"));

            IngestionException e = assertThrows(IngestionException.class,
                    () -> slow.client.searchApplicationsByEmail(List.of(A)));

            assertEquals("Zoho Recruit request failed: server unreachable or timed out", e.getMessage());
        }
    }

    @Test
    void malformedResponsesFail() throws Exception {
        for (String body : List.of("not json", "[]", "{\"info\":{}}", "{\"data\":[\"x\"]}",
                "{\"data\":[],\"info\":{\"more_records\":true}}")) {
            try (ZohoTestSupport bad = new ZohoTestSupport()) {
                bad.enqueueToken("token-1", 3600);
                bad.enqueueJson(200, body);

                IngestionException e = assertThrows(IngestionException.class,
                        () -> bad.client.searchApplicationsByEmail(List.of(A)), body);
                assertTrue(e.getMessage().startsWith("Malformed Zoho Recruit response"), body);
            }
        }
    }

    @Test
    void noEmailsMeansNoRequests() throws Exception {
        assertTrue(zoho.client.searchApplicationsByEmail(List.of()).isEmpty());
        zoho.assertRequestCount(0);
    }
}
