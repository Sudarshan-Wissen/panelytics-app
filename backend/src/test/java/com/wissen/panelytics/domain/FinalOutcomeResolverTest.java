package com.wissen.panelytics.domain;

import com.wissen.panelytics.domain.model.CandidateProfile;
import com.wissen.panelytics.domain.model.FinalOutcome;
import com.wissen.panelytics.domain.model.FinalOutcomeResult;
import com.wissen.panelytics.domain.model.FinalSelectSettings;
import com.wissen.panelytics.domain.model.RowOutcome;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

/**
 * Covers the Final outcome rule chain in docs/FUNCTIONAL_SPEC.md: Joined, then
 * TechEd (always final when present), then the optional R2 fallback (off by
 * default), then R2/R1 results, with in-flight candidates resolving to Pending.
 */
class FinalOutcomeResolverTest {

    private static final FinalSelectSettings DEFAULTS = FinalSelectSettings.defaults();

    @Test
    void finalStatusJoinedWinsOverEverything() {
        CandidateProfile p = new CandidateProfile("a@x.com");
        p.finalStatusJoined = true;
        p.techEdOutcome = RowOutcome.FAIL; // even if TechEd said reject
        FinalOutcomeResult result = FinalOutcomeResolver.resolve(p, DEFAULTS);
        assertEquals(FinalOutcome.SELECTED, result.outcome());
        assertEquals("Final Status: Joined", result.basis());
    }

    @Test
    void techEdSelectBeatsR2WhenBothExist() {
        CandidateProfile p = new CandidateProfile("b@x.com");
        p.r2Outcome = RowOutcome.FAIL;
        p.techEdOutcome = RowOutcome.PASS;
        p.techEdRowExists = true;
        FinalOutcomeResult result = FinalOutcomeResolver.resolve(p, DEFAULTS);
        assertEquals(FinalOutcome.SELECTED, result.outcome());
        assertEquals("TechEd Select", result.basis());
    }

    @Test
    void r2FallbackIsOffByDefault() {
        assertEquals(false, DEFAULTS.r2Fallback());
    }

    @Test
    void r2PassWithNoTechEdIsPendingByDefault() {
        CandidateProfile p = new CandidateProfile("c@x.com");
        p.r1Outcome = RowOutcome.PASS;
        p.r2Outcome = RowOutcome.PASS;
        FinalOutcomeResult result = FinalOutcomeResolver.resolve(p, DEFAULTS);
        assertEquals(FinalOutcome.PENDING, result.outcome());
        assertEquals("R2 Select — awaiting TechEd", result.basis());
        assertTrue(result.comments().contains("No TechEd data available yet"));
    }

    @Test
    void r2FailWithNoTechEdIsRejected() {
        CandidateProfile p = new CandidateProfile("c2@x.com");
        p.r2Outcome = RowOutcome.FAIL;
        FinalOutcomeResult result = FinalOutcomeResolver.resolve(p, DEFAULTS);
        assertEquals(FinalOutcome.REJECTED, result.outcome());
        assertEquals("R2 Reject", result.basis());
    }

    @Test
    void r2FallbackWhenEnabledMakesR2Final() {
        CandidateProfile p = new CandidateProfile("c3@x.com");
        p.r2Outcome = RowOutcome.PASS;
        FinalSelectSettings withFallback = new FinalSelectSettings(true, true);
        FinalOutcomeResult result = FinalOutcomeResolver.resolve(p, withFallback);
        assertEquals(FinalOutcome.SELECTED, result.outcome());
        assertEquals("R2 Select", result.basis());
        assertTrue(result.comments().contains("R2 result used as final"));
    }

    @Test
    void r2FallbackNeverOverridesTechEd() {
        CandidateProfile p = new CandidateProfile("c4@x.com");
        p.r2Outcome = RowOutcome.PASS;
        p.techEdOutcome = RowOutcome.FAIL;
        p.techEdRowExists = true;
        FinalOutcomeResult result = FinalOutcomeResolver.resolve(p, new FinalSelectSettings(true, true));
        assertEquals(FinalOutcome.REJECTED, result.outcome());
        assertEquals("TechEd Reject", result.basis());
    }

    @Test
    void techEdWithoutAnyR2DataIsStillFinal() {
        CandidateProfile p = new CandidateProfile("c5@x.com");
        p.r1Outcome = RowOutcome.PASS;
        p.techEdOutcome = RowOutcome.PASS;
        p.techEdRowExists = true;
        FinalOutcomeResult result = FinalOutcomeResolver.resolve(p, DEFAULTS);
        assertEquals(FinalOutcome.SELECTED, result.outcome());
        assertEquals("TechEd Select", result.basis());
    }

    @Test
    void r1PassWithNoDownstreamDataIsPendingNotRejected() {
        CandidateProfile p = new CandidateProfile("d@x.com");
        p.r1Outcome = RowOutcome.PASS;
        FinalOutcomeResult result = FinalOutcomeResolver.resolve(p, DEFAULTS);
        assertEquals(FinalOutcome.PENDING, result.outcome());
        assertTrue(result.comments().contains("No R2 or TechEd data available yet"));
    }

    @Test
    void r1FailIsStillTerminalRejected() {
        CandidateProfile p = new CandidateProfile("e@x.com");
        p.r1Outcome = RowOutcome.FAIL;
        FinalOutcomeResult result = FinalOutcomeResolver.resolve(p, DEFAULTS);
        assertEquals(FinalOutcome.REJECTED, result.outcome());
    }

    @Test
    void noRoundDataAtAllIsPending() {
        CandidateProfile p = new CandidateProfile("f@x.com");
        FinalOutcomeResult result = FinalOutcomeResolver.resolve(p, DEFAULTS);
        assertEquals(FinalOutcome.PENDING, result.outcome());
        assertEquals("No round data yet", result.basis());
    }

    @Test
    void joinedRuleCanBeSwitchedOff() {
        CandidateProfile p = new CandidateProfile("g@x.com");
        p.finalStatusJoined = true;
        p.techEdOutcome = RowOutcome.FAIL;
        p.techEdRowExists = true;
        FinalOutcomeResult result = FinalOutcomeResolver.resolve(p, new FinalSelectSettings(false, false));
        assertEquals(FinalOutcome.REJECTED, result.outcome());
    }

    @Test
    void conflictingTechEdDecisionsAreFlaggedInComments() {
        CandidateProfile p = new CandidateProfile("h@x.com");
        p.techEdOutcome = RowOutcome.PASS;
        p.techEdRowExists = true;
        p.techEdConflict = true;
        FinalOutcomeResult result = FinalOutcomeResolver.resolve(p, DEFAULTS);
        assertTrue(result.comments().contains("conflicting TechEd decisions"));
    }
}
