package com.wissen.panelytics.domain;

import com.wissen.panelytics.domain.model.CandidateProfile;
import com.wissen.panelytics.domain.model.InterviewRow;
import com.wissen.panelytics.domain.model.Round;
import com.wissen.panelytics.domain.model.RowOutcome;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

class CandidateProfileBuilderTest {

    @Test
    void anyFailRowForARoundMakesTheWholeRoundFail() {
        List<InterviewRow> rows = List.of(
                row("p1", "cand@x.com", Round.R1, RowOutcome.PASS),
                row("p2", "cand@x.com", Round.R1, RowOutcome.FAIL)
        );
        Map<String, CandidateProfile> profiles = CandidateProfileBuilder.build(rows);
        assertEquals(RowOutcome.FAIL, profiles.get("cand@x.com").r1Outcome);
    }

    @Test
    void conflictingTechEdDecisionsAreDetected() {
        List<InterviewRow> rows = List.of(
                row("bob", "cand@x.com", Round.TECHED, RowOutcome.PASS),
                row("bob", "cand@x.com", Round.TECHED, RowOutcome.FAIL)
        );
        CandidateProfile profile = CandidateProfileBuilder.build(rows).get("cand@x.com");
        assertTrue(profile.techEdConflict);
    }

    @Test
    void finalStatusJoinedIsCaseInsensitiveSubstringMatch() {
        InterviewRow r = new InterviewRow("bob", "cand@x.com", "Jane Doe", "Java", Round.TECHED, RowOutcome.PASS,
                LocalDate.now(), "TechEd Java", "Offer JOINED on 01-Feb", false, "SELECTED");
        CandidateProfile profile = CandidateProfileBuilder.build(List.of(r)).get("cand@x.com");
        assertTrue(profile.finalStatusJoined);
    }

    private static InterviewRow row(String panelist, String candidate, Round round, RowOutcome outcome) {
        return new InterviewRow(panelist, candidate, "", "Java", round, outcome,
                LocalDate.now(), round + " Java", "", false, outcome == RowOutcome.PASS ? "HIRE" : "REJECT");
    }
}
