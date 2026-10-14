package com.wissen.panelytics.api.dto;

import com.wissen.panelytics.domain.model.Verdict;

/**
 * Thin API-facing view of {@link Verdict}: the score, its band, and the four 0–100 inputs the
 * grid's Verdict popover shows (docs/FUNCTIONAL_SPEC.md, Verdict). Inputs are rounded to one
 * decimal; any of them is null when the row has nothing to compute it from.
 *
 * @param band  GOOD, OK, BAD, LOW_SAMPLE or INSUFFICIENT_DATA
 */
public record VerdictResponse(
        Integer score,
        String band,
        boolean provisional,
        Double hitRatio,
        Double calibration,
        Double downstream,
        double sample
) {
    public static VerdictResponse from(Verdict v) {
        return new VerdictResponse(v.score(), v.band().name(), v.provisional(),
                Rounding.round1(v.hitRatio()), Rounding.round1(v.calibration()),
                Rounding.round1(v.downstream()), Rounding.round1(v.sample()));
    }
}
