package com.wissen.panelytics.api.dto;

import com.wissen.panelytics.domain.PassRateBenchmark;
import com.wissen.panelytics.domain.model.Round;
import com.wissen.panelytics.domain.model.RoundBreakdown;

import java.util.Map;

/**
 * Thin API-facing view of RoundBreakdown — one round's (R1/R2/TechEd) slice of an
 * AggregatedRowResponse, always present (interviews:0 when this row has none at that round).
 * These are the Round breakdown columns in docs/FUNCTIONAL_SPEC.md: Interviews, Pass, Reject,
 * Pass Rate, Deviation from PRMedian, Selected.
 *
 * @param passRatePct  passes ÷ interviews × 100, or null when interviews is 0
 * @param deviationPp  passRatePct − this round's PRMedian, in percentage points (signed), or null
 *                     when the round has no PRMedian or this row has no interviews at it
 * @param prMedianPct  this round's PRMedian, or null when no panelist had enough interviews in it
 * @param selected     of this round's passes, how many candidates finally resolved Selected
 * @param statusCounts raw label -> count behind passes/rejects, e.g. {"HIRE": 5, "MUST_HIRE": 2}
 */
public record RoundStatsResponse(
        int interviews,
        int passes,
        int rejects,
        Double passRatePct,
        Double deviationPp,
        Double prMedianPct,
        int selected,
        Map<String, Integer> statusCounts
) {
    public static RoundStatsResponse from(Round round, RoundBreakdown b, PassRateBenchmark benchmark) {
        Double passRate = b.interviews() == 0 ? null : PassRateBenchmark.passRatePct(b);
        return new RoundStatsResponse(b.interviews(), b.passes(), b.rejects(),
                Rounding.round1(passRate),
                Rounding.round1(benchmark.deviation(round, b)),
                Rounding.round1(benchmark.median(round)),
                b.finalSelected(), b.statusCounts());
    }
}
