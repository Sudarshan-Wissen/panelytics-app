package com.wissen.panelytics.domain.model;

import java.util.Map;

/**
 * One round's (R1 / R2 / TechEd) slice of an AggregatedRow — the Round breakdown in
 * docs/FUNCTIONAL_SPEC.md. Always present on an AggregatedRow (never null) —
 * {@code interviews == 0} means this row simply has no interviews at that round.
 *
 * @param interviews     interviews at this round
 * @param passes         interviews at this round the panelist passed (HIRE/MUST_HIRE for R1/R2,
 *                       a SELECT decision for TechEd)
 * @param rejects        interviews at this round the panelist failed
 * @param statusCounts   raw label -> count, e.g. {"HIRE": 5, "MUST_HIRE": 2, "REJECT": 3,
 *                       "KNOWLEDGE_GAP": 1} — the detail behind passes/rejects (see
 *                       {@link com.wissen.panelytics.domain.ResultStatusLabeler})
 * @param finalSelected  of this round's passes, how many candidates finally resolved Selected
 * @param finalRejected  of this round's passes, how many finally resolved Rejected
 * @param finalPending   of this round's passes, how many are still Pending
 * @param clearedNext    of this round's passes, how many cleared the very next gate: an R1 pass
 *                       whose candidate passed R2, an R2 pass whose candidate passed TechEd, a
 *                       TechEd pass whose candidate was finally Selected
 */
public record RoundBreakdown(
        int interviews,
        int passes,
        int rejects,
        Map<String, Integer> statusCounts,
        int finalSelected,
        int finalRejected,
        int finalPending,
        int clearedNext
) {
    public static final RoundBreakdown EMPTY = new RoundBreakdown(0, 0, 0, Map.of(), 0, 0, 0, 0);
}
