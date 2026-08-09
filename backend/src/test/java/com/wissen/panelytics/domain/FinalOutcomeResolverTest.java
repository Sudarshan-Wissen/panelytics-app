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
 * Covers the precedence chain from PANELYTICS_CONTEXT.md §4 plus the one
 * deliberate tri-state change documented in this class's counterpart
 * javadoc and in the architecture plan §5.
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
    void r2FallbackOnlyAppliesWhenNoTechEdData() {
        CandidateProfile p = new CandidateProfile("c@x.com");
        p.r2Outcome = RowOutcome.PASS;
        FinalOutcomeResult result = FinalOutcomeResolver.resolve(p, DEFAULTS);
        assertEquals(FinalOutcome.SELECTED, result.outcome());
        assertEquals("R2 Select", result.basis());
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
    void r2DataExistsButSettingDisabledIsRejectedNotPending() {
        CandidateProfile p = new CandidateProfile("g@x.com");
        p.r2Outcome = RowOutcome.PASS;
        FinalSelectSettings noFallback = new FinalSelectSettings(true, false, true);
        FinalOutcomeResult result = FinalOutcomeResolver.resolve(p, noFallback);
        assertEquals(FinalOutcome.REJECTED, result.outcome());
        assertTrue(result.basis().contains("(not used)"));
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
