package com.wissen.panelytics.domain.model;

/**
 * A row's Verdict and the four inputs behind it — docs/FUNCTIONAL_SPEC.md (Verdict).
 * Every input is on a 0–100 scale; an input is null when the row has nothing to compute it from.
 *
 * @param score        0–100 composite, or null when Hit Ratio, Calibration or Downstream is null
 * @param band         the label shown in the grid
 * @param provisional  true when a score exists but the band is withheld as Low sample
 * @param deviation    the row's Deviation from PRMedian, in percentage points (signed)
 * @param prMedian     the PRMedian the row is measured against (interview-weighted over its rounds)
 */
public record Verdict(
        Integer score,
        Band band,
        boolean provisional,
        Double hitRatio,
        Double calibration,
        Double downstream,
        double sample,
        Double deviation,
        Double prMedian
) {
    public enum Band {
        GOOD, OK, BAD, LOW_SAMPLE, INSUFFICIENT_DATA
    }
}
