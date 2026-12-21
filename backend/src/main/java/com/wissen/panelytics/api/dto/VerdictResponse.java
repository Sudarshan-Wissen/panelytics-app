package com.wissen.panelytics.api.dto;

import com.wissen.panelytics.domain.model.Verdict;

/**
 * Thin API-facing view of {@link Verdict}: the score, how much data it rests on, and the four
 * 0–100 inputs the grid's Panel Score popover shows (docs/FUNCTIONAL_SPEC.md, Panel Score). Inputs
 * are rounded to one decimal; any of them is null when the row has nothing to compute it from.
 *
 * <p>There is deliberately no Good/OK/Bad band: the API reports a number, never a label for the
 * panel (see {@link Verdict}).
 *
 * @param status  SCORED, LOW_SAMPLE or INSUFFICIENT_DATA — a statement about the data, not the panel
 */
public record VerdictResponse(
        Integer score,
        String status,
        boolean provisional,
        Double hitRatio,
        Double calibration,
        Double downstream,
        double sample
) {
    public static VerdictResponse from(Verdict v) {
        return new VerdictResponse(v.score(), v.status().name(), v.provisional(),
                Rounding.round1(v.hitRatio()), Rounding.round1(v.calibration()),
                Rounding.round1(v.downstream()), Rounding.round1(v.sample()));
    }
}
