package com.wissen.panelytics.ingestion;

import com.wissen.panelytics.domain.model.InterviewRow;
import com.wissen.panelytics.domain.model.Round;
import com.wissen.panelytics.domain.model.RowOutcome;
import com.wissen.panelytics.ingestion.zoho.ZohoApplication;
import com.wissen.panelytics.ingestion.zoho.ZohoTestSupport;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ZohoAdapterTest {

    private static final String A = "candidate.a@example.com";

    private final ZohoAdapter adapter = new ZohoAdapter(null, List.of(),
            Map.of(A, "Java Revamped"), Map.of(A, "panelist.x@example.com"));

    @Test
    void mapsASelectToAPassingTechEdRowWithSkillAndPanelistFromR1R2() {
        InterviewRow row = adapter.toRow(new ZohoApplication("1001", "Candidate.A@Example.com", "TechED Select",
                OffsetDateTime.parse("2026-10-01T23:30:00+05:30"))).orElseThrow();

        assertEquals("panelist.x@example.com", row.panelist());
        assertEquals(A, row.candidate());
        assertEquals("Java Revamped", row.skill());
        assertEquals(Round.TECHED, row.round());
        assertEquals(RowOutcome.PASS, row.outcome());
        assertEquals(LocalDate.of(2026, 10, 1), row.interviewDate()); // date as Zoho reports it, in its own offset
        assertEquals("SELECTED", row.resultLabel());
        assertFalse(row.techEdUnassigned());
    }

    @Test
    void mapsRejectAndKnowledgeGapToFail() {
        assertEquals("REJECTED", adapter.toRow(new ZohoApplication("1", A, "TechEd Reject", null)).orElseThrow().resultLabel());
        InterviewRow kg = adapter.toRow(new ZohoApplication("2", A, "TechEd KG", null)).orElseThrow();
        assertEquals(RowOutcome.FAIL, kg.outcome());
        assertEquals("KNOWLEDGE_GAP", kg.resultLabel());
    }

    @Test
    void keepsANullTimestampAsANullDate() {
        assertNull(adapter.toRow(new ZohoApplication("1", A, "TechED Select", null)).orElseThrow().interviewDate());
    }

    @Test
    void creditsAnUnknownCandidateToTheUnassignedBucket() {
        InterviewRow row = adapter.toRow(new ZohoApplication("1", "other@example.com", "TechED Select", null)).orElseThrow();

        assertEquals("Unassigned TechEd panelist", row.panelist());
        assertTrue(row.techEdUnassigned());
        assertEquals("", row.skill());
    }

    @Test
    void excludesNonDecisionStatusesAndMissingEmails() {
        assertTrue(adapter.toRow(new ZohoApplication("1", A, "Scheduled", null)).isEmpty());
        assertTrue(adapter.toRow(new ZohoApplication("2", A, null, null)).isEmpty());
        assertTrue(adapter.toRow(new ZohoApplication("3", null, "TechED Select", null)).isEmpty());
    }

    @Test
    void fetchReturnsOnlyDecisionRows() throws Exception {
        try (ZohoTestSupport zoho = new ZohoTestSupport()) {
            zoho.enqueueToken("token-1", 3600);
            zoho.enqueuePage(false,
                    new String[]{"1001", A, "TechED Select", null},
                    new String[]{"1002", A, "Scheduled", null});

            List<InterviewRow> rows = new ZohoAdapter(zoho.client, List.of(A), Map.of(), Map.of()).fetch();

            assertEquals(1, rows.size());
            assertEquals("zoho_recruit", adapter.sourceName());
        }
    }
}
