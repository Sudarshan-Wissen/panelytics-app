package com.wissen.panelytics.domain;

import com.wissen.panelytics.domain.model.RowOutcome;
import org.junit.jupiter.api.Test;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class ResultMapperTest {

    @Test
    void r1r2HireAndMustHireArePass() {
        assertEquals(RowOutcome.PASS, ResultMapper.mapR1R2Result("HIRE").orElseThrow());
        assertEquals(RowOutcome.PASS, ResultMapper.mapR1R2Result("MUST_HIRE").orElseThrow());
        assertEquals(RowOutcome.PASS, ResultMapper.mapR1R2Result("  hire  ").orElseThrow());
    }

    @Test
    void r1r2RejectAndKnowledgeGapAreFail() {
        assertEquals(RowOutcome.FAIL, ResultMapper.mapR1R2Result("REJECT").orElseThrow());
        assertEquals(RowOutcome.FAIL, ResultMapper.mapR1R2Result("KNOWLEDGE_GAP").orElseThrow());
    }

    @Test
    void naAndUnrecognizedAreExcluded() {
        assertTrue(ResultMapper.mapR1R2Result("NA").isEmpty());
        assertTrue(ResultMapper.mapR1R2Result("Withdrawn").isEmpty());
        assertTrue(ResultMapper.mapR1R2Result(null).isEmpty());
    }

    @Test
    void techEdDecisionUsesContainsMatch() {
        assertEquals(RowOutcome.PASS, ResultMapper.mapTechEdDecision("Panel Select - Strong Hire").orElseThrow());
        assertEquals(RowOutcome.FAIL, ResultMapper.mapTechEdDecision("Reject - Weak Fundamentals").orElseThrow());
        assertEquals(RowOutcome.FAIL, ResultMapper.mapTechEdDecision("KG - major gaps").orElseThrow());
    }

    @Test
    void techEdScheduledIsExcluded() {
        assertTrue(ResultMapper.mapTechEdDecision("Scheduled").isEmpty());
        assertTrue(ResultMapper.mapTechEdDecision(null).isEmpty());
    }
}
