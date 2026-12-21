package com.wissen.panelytics.domain;

import com.wissen.panelytics.domain.model.AggregatedRow;
import com.wissen.panelytics.domain.model.InterviewRow;
import com.wissen.panelytics.domain.model.Round;
import com.wissen.panelytics.domain.model.RoundBreakdown;
import com.wissen.panelytics.domain.model.RowOutcome;
import com.wissen.panelytics.domain.model.Verdict;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** The Panel Score worked example in docs/FUNCTIONAL_SPEC.md, plus the score-status and gate rules. */
class VerdictScorerTest {

    private static final double EPS = 1e-9;

    /** R1 PRMedian = 50% (Pass Rates 10, 40, 50, 55, 60). */
    private static final PassRateBenchmark R1_MEDIAN_50 = PassRateBenchmark.compute(fiveR1Panelists());

    @Test
    void workedExamplePanelistCScoresSeventySix() {
        // 12 R1 interviews, 6 passes (50% = the median); of the 6, 4 passed R2;
        // final outcomes 3 Selected, 2 Rejected, 1 Pending; Hit Ratio with pending excluded = 60%.
        AggregatedRow c = r1Row(12, 6, 4, 60.0);
        Verdict v = VerdictScorer.score(c, R1_MEDIAN_50);

        assertEquals(60.0, v.hitRatio(), EPS);
        assertEquals(100.0, v.calibration(), EPS);
        assertEquals(400.0 / 6, v.downstream(), EPS);
        assertEquals(100.0, v.sample(), EPS);
        assertEquals(0.0, v.deviation(), EPS);
        assertEquals(50.0, v.prMedian(), EPS);
        assertEquals(76, v.score());
        assertEquals(Verdict.ScoreStatus.SCORED, v.status());
    }

    @Test
    void workedExamplePanelistACalibrationTakesTwentyPointsOff() {
        // A: 10% against the 50% median (−40 pp) -> Calibration 100 − 40/50×100 = 20.
        AggregatedRow a = r1Row(10, 1, 0, null);
        Verdict v = VerdictScorer.score(a, R1_MEDIAN_50);
        assertEquals(-40.0, v.deviation(), EPS);
        assertEquals(20.0, v.calibration(), EPS);
        // "With everything else equal to C": 24 + 0.25×20 + 16.67 + 10 = 55.67 -> 56, OK.
        assertEquals(56, VerdictScorer.composite(60.0, 20.0, 400.0 / 6, 100.0));
    }

    @Test
    void passingFarMoreThanPeersAlsoLowersCalibration() {
        AggregatedRow lenient = r1Row(10, 9, 9, 50.0);  // 90% vs 50% -> +40 pp
        Verdict v = VerdictScorer.score(lenient, R1_MEDIAN_50);
        assertEquals(40.0, v.deviation(), EPS);
        assertEquals(20.0, v.calibration(), EPS);
    }

    @Test
    void calibrationNeverGoesBelowZero() {
        AggregatedRow extreme = r1Row(10, 10, 10, 100.0);  // 100% vs a 30% median: +70 pp, more than the median
        assertEquals(0.0, VerdictScorer.score(extreme, PassRateBenchmark.compute(lowMedianPanelists())).calibration(), EPS);
    }

    /**
     * The score is a number and nothing else: a strong, a middling and a weak row all come back
     * SCORED, with no Good/OK/Bad label anywhere (product decision, 16 Dec 2026 — see Verdict).
     */
    @Test
    void scoresSpanTheRangeWithoutEverLabellingThePanel() {
        Verdict strong = VerdictScorer.score(r1Row(10, 5, 5, 100.0), R1_MEDIAN_50);
        Verdict middling = VerdictScorer.score(r1Row(10, 5, 2, 50.0), R1_MEDIAN_50);
        Verdict weak = VerdictScorer.score(r1Row(10, 1, 0, 0.0), R1_MEDIAN_50);

        assertEquals(100, strong.score());
        assertEquals(65, middling.score());
        assertEquals(15, weak.score());
        for (Verdict v : List.of(strong, middling, weak)) {
            assertEquals(Verdict.ScoreStatus.SCORED, v.status());
            assertFalse(v.provisional());
        }
    }

    @Test
    void underFiveInterviewsIsLowSampleWithAProvisionalScore() {
        Verdict v = VerdictScorer.score(r1Row(4, 2, 2, 100.0), R1_MEDIAN_50);
        assertEquals(Verdict.ScoreStatus.LOW_SAMPLE, v.status());
        assertTrue(v.provisional());
        assertEquals(40.0, v.sample(), EPS);
    }

    @Test
    void noPassesMeansInsufficientData() {
        Verdict v = VerdictScorer.score(r1Row(10, 0, 0, null), R1_MEDIAN_50);
        assertEquals(Verdict.ScoreStatus.INSUFFICIENT_DATA, v.status());
        assertNull(v.score());
        assertNull(v.downstream());
        assertFalse(v.provisional());
    }

    @Test
    void noBenchmarkForTheRowsRoundMeansInsufficientData() {
        AggregatedRow r2Only = new AggregatedRow("p@x.com", null, List.of("Java"), null, List.of(Round.R2), null,
                10, 5, null, null, 50.0, 40.0, 60.0, 3, 2, 0,
                RoundBreakdown.EMPTY, new RoundBreakdown(10, 5, 5, Map.of(), 3, 2, 0, 3), RoundBreakdown.EMPTY, 1, Map.of());
        Verdict v = VerdictScorer.score(r2Only, R1_MEDIAN_50);
        assertNull(v.calibration());
        assertEquals(Verdict.ScoreStatus.INSUFFICIENT_DATA, v.status());
    }

    /** A panelist row covering R1 only. */
    private static AggregatedRow r1Row(int interviews, int passes, int clearedNext, Double hitRatioPct) {
        RoundBreakdown r1 = new RoundBreakdown(interviews, passes, interviews - passes, Map.of(), 0, 0, 0, clearedNext);
        return new AggregatedRow("p@x.com", null, List.of("Java"), null, List.of(Round.R1), null,
                interviews, passes, null, null, 100.0 * passes / interviews, null, hitRatioPct, 0, 0, 0,
                r1, RoundBreakdown.EMPTY, RoundBreakdown.EMPTY, 1, Map.of());
    }

    private static List<InterviewRow> fiveR1Panelists() {
        List<InterviewRow> rows = new ArrayList<>();
        add(rows, "a", 10, 1);
        add(rows, "b", 10, 4);
        add(rows, "c", 12, 6);
        add(rows, "d", 20, 11);
        add(rows, "e", 10, 6);
        return rows;
    }

    private static List<InterviewRow> lowMedianPanelists() {
        List<InterviewRow> rows = new ArrayList<>();
        add(rows, "a", 10, 2);
        add(rows, "b", 10, 3);
        add(rows, "c", 10, 4);
        return rows;  // median 30% -> 100% is +70 pp, more than the median itself
    }

    private static void add(List<InterviewRow> rows, String panelist, int interviews, int passes) {
        for (int i = 0; i < interviews; i++) {
            rows.add(new InterviewRow(panelist + "@x.com", panelist + i + "@cand.com", "", "Java", Round.R1,
                    i < passes ? RowOutcome.PASS : RowOutcome.FAIL, LocalDate.of(2026, 1, 1), "R1 Java", "", false, null));
        }
    }
}
