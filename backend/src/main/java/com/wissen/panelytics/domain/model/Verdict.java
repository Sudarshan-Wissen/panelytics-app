package com.wissen.panelytics.domain.model;

/**
 * A row's Panel Score and the four inputs behind it — docs/FUNCTIONAL_SPEC.md (Panel Score).
 * Every input is on a 0–100 scale; an input is null when the row has nothing to compute it from.
 *
 * <p>Product decision (16 Dec 2026): the score carries no Good/OK/Bad label. A panel is reported as
 * a number out of 100 and the inputs behind it, and the reader decides what that means. {@link
 * ScoreStatus} is deliberately about the <em>data</em> (is there enough of it?), never about the
 * panel. Do not reintroduce judgement bands here.
 *
 * @param score        0–100 composite, or null when Hit Ratio, Calibration or Downstream is null
 * @param status       whether the score is usable, thin-sample or not computable
 * @param provisional  true when a score exists but the row has fewer than
 *                     {@link com.wissen.panelytics.domain.PassRateBenchmark#MIN_SAMPLE_INTERVIEWS}
 *                     interviews behind it
 * @param deviation    the row's Deviation from PRMedian, in percentage points (signed)
 * @param prMedian     the PRMedian the row is measured against (interview-weighted over its rounds)
 */
public record Verdict(
        Integer score,
        ScoreStatus status,
        boolean provisional,
        Double hitRatio,
        Double calibration,
        Double downstream,
        double sample,
        Double deviation,
        Double prMedian
) {
    /** How much the score can be relied on — a statement about the data, not about the panel. */
    public enum ScoreStatus {
        /** A score was computed from a sample at or above the minimum. */
        SCORED,
        /** A score was computed, but from fewer than the minimum interviews. */
        LOW_SAMPLE,
        /** No score: the row has no Hit Ratio, Calibration or Downstream to compute one from. */
        INSUFFICIENT_DATA
    }
}
