package com.wissen.panelytics.domain;

import com.wissen.panelytics.domain.model.InterviewRow;
import com.wissen.panelytics.domain.model.Round;
import com.wissen.panelytics.domain.model.RoundBreakdown;
import com.wissen.panelytics.domain.model.RowOutcome;

import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.List;
import java.util.Map;

/**
 * PRMedian and Deviation, per docs/FUNCTIONAL_SPEC.md (Ratios and metrics).
 *
 * <p>PRMedian is the median Pass Rate of all panelists in the same round, across skills, over
 * the rows passed in (the selected period). Panelists with fewer than
 * {@link #MIN_SAMPLE_INTERVIEWS} interviews in that round are left out, so a thin sample can't
 * pull the benchmark. It is computed from the raw rows, not from aggregated rows, so it is the
 * same whatever Group By the caller is showing.
 *
 * <p>A row's Deviation is the interview-weighted average of its per-round deviations
 * ({@code Pass Rate − PRMedian} for each round it covers). Rounds where the row is itself Low
 * sample still count towards its own deviation; they are only left out of the median.
 */
public final class PassRateBenchmark {

    /** Below this many interviews (in a round, or in a row) a panelist is "Low sample". */
    public static final int MIN_SAMPLE_INTERVIEWS = 5;

    private final Map<Round, Double> medians;

    private PassRateBenchmark(Map<Round, Double> medians) {
        this.medians = medians;
    }

    public static PassRateBenchmark compute(List<InterviewRow> rows) {
        // panelist -> round -> {interviews, passes}
        Map<Round, Map<String, int[]>> counts = new EnumMap<>(Round.class);
        for (InterviewRow r : rows) {
            int[] c = counts.computeIfAbsent(r.round(), k -> new HashMap<>())
                    .computeIfAbsent(r.panelist(), k -> new int[2]);
            c[0]++;
            if (r.outcome() == RowOutcome.PASS) c[1]++;
        }

        Map<Round, Double> medians = new EnumMap<>(Round.class);
        counts.forEach((round, byPanelist) -> {
            List<Double> rates = new ArrayList<>();
            for (int[] c : byPanelist.values()) {
                if (c[0] >= MIN_SAMPLE_INTERVIEWS) rates.add(100.0 * c[1] / c[0]);
            }
            Double median = median(rates);
            if (median != null) medians.put(round, median);
        });
        return new PassRateBenchmark(medians);
    }

    /** The round's PRMedian, or null when no panelist had enough interviews in that round. */
    public Double median(Round round) {
        return medians.get(round);
    }

    public Map<Round, Double> medians() {
        return Collections.unmodifiableMap(medians);
    }

    /** {@code Pass Rate − PRMedian} for one round's slice, in percentage points; null if either is unknown. */
    public Double deviation(Round round, RoundBreakdown breakdown) {
        Double median = medians.get(round);
        if (median == null || breakdown.interviews() == 0) return null;
        return passRatePct(breakdown) - median;
    }

    /**
     * The row's Deviation: per-round deviations weighted by the row's interviews in each round.
     * Rounds with no PRMedian are skipped; null when none of the row's rounds has one.
     */
    public Double rowDeviation(Map<Round, RoundBreakdown> byRound) {
        return weighted(byRound, true);
    }

    /**
     * The PRMedian a row is measured against: the round medians weighted by the row's interviews
     * in each round (the Verdict's Calibration denominator). Same skipping rule as {@link #rowDeviation}.
     */
    public Double rowMedian(Map<Round, RoundBreakdown> byRound) {
        return weighted(byRound, false);
    }

    private Double weighted(Map<Round, RoundBreakdown> byRound, boolean deviation) {
        double sum = 0;
        int weight = 0;
        for (Map.Entry<Round, RoundBreakdown> e : byRound.entrySet()) {
            RoundBreakdown b = e.getValue();
            Double median = medians.get(e.getKey());
            if (median == null || b.interviews() == 0) continue;
            double value = deviation ? passRatePct(b) - median : median;
            sum += value * b.interviews();
            weight += b.interviews();
        }
        return weight == 0 ? null : sum / weight;
    }

    public static double passRatePct(RoundBreakdown b) {
        return b.interviews() == 0 ? 0 : 100.0 * b.passes() / b.interviews();
    }

    static Double median(List<Double> values) {
        if (values.isEmpty()) return null;
        List<Double> sorted = new ArrayList<>(values);
        Collections.sort(sorted);
        int n = sorted.size();
        return n % 2 == 1 ? sorted.get(n / 2) : (sorted.get(n / 2 - 1) + sorted.get(n / 2)) / 2.0;
    }
}
