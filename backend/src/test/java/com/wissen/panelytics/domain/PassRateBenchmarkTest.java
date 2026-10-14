package com.wissen.panelytics.domain;

import com.wissen.panelytics.domain.model.InterviewRow;
import com.wissen.panelytics.domain.model.Round;
import com.wissen.panelytics.domain.model.RoundBreakdown;
import com.wissen.panelytics.domain.model.RowOutcome;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.EnumMap;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

/** PRMedian and Deviation — the worked example in docs/FUNCTIONAL_SPEC.md (Ratios and metrics). */
class PassRateBenchmarkTest {

    private static final double EPS = 1e-9;

    @Test
    void medianOfOddCountIsTheMiddleValue() {
        // A 10%, B 40%, C 50%, D 55%, E 60% -> 50%
        PassRateBenchmark b = PassRateBenchmark.compute(fiveR1Panelists());
        assertEquals(50.0, b.median(Round.R1), EPS);
    }

    @Test
    void medianOfEvenCountAveragesTheTwoMiddleValues() {
        List<InterviewRow> rows = new ArrayList<>();
        add(rows, "a", Round.R1, 10, 1);   // 10%
        add(rows, "b", Round.R1, 10, 4);   // 40%
        add(rows, "c", Round.R1, 12, 6);   // 50%
        add(rows, "d", Round.R1, 20, 11);  // 55%
        assertEquals(45.0, PassRateBenchmark.compute(rows).median(Round.R1), EPS);
    }

    @Test
    void lowSamplePanelistsAreLeftOutOfTheMedian() {
        List<InterviewRow> rows = fiveR1Panelists();
        add(rows, "f", Round.R1, 4, 0);    // 0% on 4 interviews: would make the median 45% if counted
        assertEquals(50.0, PassRateBenchmark.compute(rows).median(Round.R1), EPS);
    }

    @Test
    void roundWithNoEligiblePanelistHasNoMedian() {
        List<InterviewRow> rows = fiveR1Panelists();
        add(rows, "t", Round.TECHED, 3, 1);
        PassRateBenchmark b = PassRateBenchmark.compute(rows);
        assertNull(b.median(Round.TECHED));
        assertNull(b.median(Round.R2));
    }

    @Test
    void roundsHaveSeparateMedians() {
        List<InterviewRow> rows = fiveR1Panelists();
        add(rows, "h", Round.TECHED, 10, 2);  // 20%
        add(rows, "i", Round.TECHED, 10, 4);  // 40%
        add(rows, "j", Round.TECHED, 10, 3);  // 30%
        PassRateBenchmark b = PassRateBenchmark.compute(rows);
        assertEquals(50.0, b.median(Round.R1), EPS);
        assertEquals(30.0, b.median(Round.TECHED), EPS);
    }

    @Test
    void deviationOfTheStrictPanelIsMinusForty() {
        PassRateBenchmark b = PassRateBenchmark.compute(fiveR1Panelists());
        RoundBreakdown panelA = breakdown(10, 1);
        assertEquals(-40.0, b.deviation(Round.R1, panelA), EPS);
        assertEquals(-40.0, b.rowDeviation(Map.of(Round.R1, panelA)), EPS);
    }

    @Test
    void rowDeviationIsInterviewWeightedAcrossRounds() {
        List<InterviewRow> rows = fiveR1Panelists();
        add(rows, "h", Round.TECHED, 10, 2);
        add(rows, "i", Round.TECHED, 10, 4);
        add(rows, "j", Round.TECHED, 10, 3);
        PassRateBenchmark b = PassRateBenchmark.compute(rows);

        // R1: 10 interviews at 50% (0 pp vs 50%); TechEd: 6 interviews at 50% (+20 pp vs 30%).
        Map<Round, RoundBreakdown> g = new EnumMap<>(Round.class);
        g.put(Round.R1, breakdown(10, 5));
        g.put(Round.TECHED, breakdown(6, 3));
        assertEquals((0 * 10 + 20 * 6) / 16.0, b.rowDeviation(g), EPS);     // 7.5 pp
        assertEquals((50 * 10 + 30 * 6) / 16.0, b.rowMedian(g), EPS);       // 42.5 %
    }

    @Test
    void lowSampleRoundStillCountsTowardsItsOwnRowDeviation() {
        PassRateBenchmark b = PassRateBenchmark.compute(fiveR1Panelists());
        RoundBreakdown thin = breakdown(2, 2);  // 100% on 2 interviews
        assertEquals(50.0, b.rowDeviation(Map.of(Round.R1, thin)), EPS);
    }

    @Test
    void rowWithNoBenchmarkedRoundHasNoDeviation() {
        PassRateBenchmark b = PassRateBenchmark.compute(fiveR1Panelists());
        assertNull(b.rowDeviation(Map.of(Round.R2, breakdown(8, 4))));
        assertNull(b.rowMedian(Map.of(Round.R2, breakdown(8, 4))));
    }

    private static List<InterviewRow> fiveR1Panelists() {
        List<InterviewRow> rows = new ArrayList<>();
        add(rows, "a", Round.R1, 10, 1);   // 10%
        add(rows, "b", Round.R1, 10, 4);   // 40%
        add(rows, "c", Round.R1, 12, 6);   // 50%
        add(rows, "d", Round.R1, 20, 11);  // 55%
        add(rows, "e", Round.R1, 10, 6);   // 60%
        return rows;
    }

    private static void add(List<InterviewRow> rows, String panelist, Round round, int interviews, int passes) {
        for (int i = 0; i < interviews; i++) {
            RowOutcome outcome = i < passes ? RowOutcome.PASS : RowOutcome.FAIL;
            rows.add(new InterviewRow(panelist + "@x.com", panelist + i + "-" + round + "@cand.com", "", "Java",
                    round, outcome, LocalDate.of(2026, 1, 1), round + " Java", "", false, null));
        }
    }

    private static RoundBreakdown breakdown(int interviews, int passes) {
        return new RoundBreakdown(interviews, passes, interviews - passes, Map.of(), 0, 0, 0, 0);
    }
}
