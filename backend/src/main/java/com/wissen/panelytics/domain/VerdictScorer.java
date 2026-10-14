package com.wissen.panelytics.domain;

import com.wissen.panelytics.domain.model.AggregatedRow;
import com.wissen.panelytics.domain.model.Round;
import com.wissen.panelytics.domain.model.RoundBreakdown;
import com.wissen.panelytics.domain.model.Verdict;

import java.util.EnumMap;
import java.util.Map;

/**
 * The composite Verdict — docs/FUNCTIONAL_SPEC.md (Verdict):
 *
 * <pre>
 * Score = round(0.40 × HitRatio + 0.25 × Calibration + 0.25 × Downstream + 0.10 × Sample)
 * </pre>
 *
 * <ul>
 *   <li>HitRatio — the row's Hit Ratio (pending in its denominator only when the caller asked
 *       for that when aggregating).</li>
 *   <li>Calibration — {@code max(0, 100 − |Deviation| ÷ PRMedian × 100)}, using the row's
 *       interview-weighted deviation and PRMedian across the rounds it covers. Passing far more
 *       and passing far fewer than peers both lower it.</li>
 *   <li>Downstream — {@code min(100, Cleared next ÷ Passes × 100)}, cleared-next counted round by
 *       round so it measures the very next gate rather than repeating Hit Ratio.</li>
 *   <li>Sample — {@code min(100, Interviews ÷ 10 × 100)}.</li>
 * </ul>
 *
 * <p>Bands: Good ≥ 75, OK 50–74, Bad &lt; 50. Rows under {@link PassRateBenchmark#MIN_SAMPLE_INTERVIEWS}
 * interviews read Low sample whatever the score (the score is kept, marked provisional); rows where
 * the score can't be computed read Insufficient data. The weights are a proposal not yet validated
 * against outcomes.
 */
public final class VerdictScorer {

    static final double W_HIT_RATIO = 0.40;
    static final double W_CALIBRATION = 0.25;
    static final double W_DOWNSTREAM = 0.25;
    static final double W_SAMPLE = 0.10;
    static final int TARGET_SAMPLE_INTERVIEWS = 10;

    private VerdictScorer() {
    }

    public static Verdict score(AggregatedRow row, PassRateBenchmark benchmark) {
        Map<Round, RoundBreakdown> byRound = byRound(row);

        Double deviation = benchmark.rowDeviation(byRound);
        Double prMedian = benchmark.rowMedian(byRound);
        Double calibration = deviation == null || prMedian == null || prMedian == 0
                ? null
                : Math.max(0, 100 - Math.abs(deviation) / prMedian * 100);

        int clearedNext = byRound.values().stream().mapToInt(RoundBreakdown::clearedNext).sum();
        Double downstream = row.passes() == 0 ? null : Math.min(100, 100.0 * clearedNext / row.passes());

        double sample = Math.min(100, 100.0 * row.interviews() / TARGET_SAMPLE_INTERVIEWS);
        Double hitRatio = row.hitRatioPct();

        Integer score = hitRatio == null || calibration == null || downstream == null
                ? null
                : composite(hitRatio, calibration, downstream, sample);

        Verdict.Band band;
        boolean provisional = false;
        if (row.interviews() < PassRateBenchmark.MIN_SAMPLE_INTERVIEWS) {
            band = Verdict.Band.LOW_SAMPLE;
            provisional = score != null;
        } else if (score == null) {
            band = Verdict.Band.INSUFFICIENT_DATA;
        } else if (score >= 75) {
            band = Verdict.Band.GOOD;
        } else if (score >= 50) {
            band = Verdict.Band.OK;
        } else {
            band = Verdict.Band.BAD;
        }

        return new Verdict(score, band, provisional, hitRatio, calibration, downstream, sample, deviation, prMedian);
    }

    static int composite(double hitRatio, double calibration, double downstream, double sample) {
        return (int) Math.round(W_HIT_RATIO * hitRatio + W_CALIBRATION * calibration
                + W_DOWNSTREAM * downstream + W_SAMPLE * sample);
    }

    private static Map<Round, RoundBreakdown> byRound(AggregatedRow row) {
        Map<Round, RoundBreakdown> m = new EnumMap<>(Round.class);
        m.put(Round.R1, row.r1());
        m.put(Round.R2, row.r2());
        m.put(Round.TECHED, row.techEd());
        return m;
    }
}
