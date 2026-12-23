package com.wissen.panelytics.api.dto;

import com.wissen.panelytics.domain.RecruiterStatsAggregator;
import com.wissen.panelytics.domain.model.FinalSelectSettings;
import com.wissen.panelytics.domain.model.InterviewRow;
import com.wissen.panelytics.domain.model.RecruiterRow;
import com.wissen.panelytics.domain.model.Round;
import com.wissen.panelytics.domain.model.RowOutcome;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/** What goes over the wire for a recruiter row. Names are made up. */
class RecruiterRowResponseTest {

    @Test
    void interviewsPerHireIsRoundedToOneDecimalLikeTheRates() {
        // Three candidates selected after R1, R2 and TechEd (9 interviews) and one rejected at R1:
        // 10 interviews for 3 selected = 3.333…, which goes out as 3.3.
        List<InterviewRow> rows = new ArrayList<>();
        for (String c : List.of("c1@x.com", "c2@x.com", "c3@x.com")) {
            rows.add(row(c, Round.R1, RowOutcome.PASS));
            rows.add(row(c, Round.R2, RowOutcome.PASS));
            rows.add(row(c, Round.TECHED, RowOutcome.PASS));
        }
        rows.add(row("c4@x.com", Round.R1, RowOutcome.FAIL));

        RecruiterRowResponse response = RecruiterRowResponse.from(aggregate(rows).get(0));

        assertEquals(10, response.interviews());
        assertEquals(3, response.selected());
        assertEquals(3.3, response.interviewsPerHire());
        assertEquals(75.0, response.conversionRatePct());
    }

    @Test
    void interviewsPerHireIsNullWhenNobodyWasSelected() {
        List<InterviewRow> rows = List.of(row("c1@x.com", Round.R1, RowOutcome.FAIL));
        assertNull(RecruiterRowResponse.from(aggregate(rows).get(0)).interviewsPerHire());
    }

    private static List<RecruiterRow> aggregate(List<InterviewRow> rows) {
        return RecruiterStatsAggregator.aggregate(rows, RecruiterStatsAggregator.attribute(rows),
                FinalSelectSettings.defaults(), false, RecruiterStatsAggregator.finalStatusAvailable(rows));
    }

    private static InterviewRow row(String candidate, Round round, RowOutcome outcome) {
        boolean pass = outcome == RowOutcome.PASS;
        String label = round == Round.TECHED ? (pass ? "SELECTED" : "REJECTED") : (pass ? "HIRE" : "REJECT");
        return new InterviewRow("Panelist P", candidate, "", "Java", round, outcome, LocalDate.of(2026, 1, 5),
                round + " Java", "", false, label, round == Round.TECHED ? null : "Recruiter A");
    }
}
