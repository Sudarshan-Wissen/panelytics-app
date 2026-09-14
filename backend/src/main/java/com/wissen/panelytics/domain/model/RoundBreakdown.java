package com.wissen.panelytics.domain.model;

import java.util.Map;

/**
 * One round's (R1 / R2 / TechEd) slice of an AggregatedRow — how many interviews happened at
 * that round, how many resolved PASS vs FAIL there, and the raw status label breakdown behind
 * that (e.g. "HIRE" vs "MUST_HIRE", both PASS; "REJECT" vs "KNOWLEDGE_GAP", both FAIL — see
 * {@link com.wissen.panelytics.domain.ResultStatusLabeler}). Always present on an AggregatedRow
 * (never null) — {@code interviews == 0} means this row simply has no interviews at that round.
 *
 * @param selectedCount  interviews at this round whose raw result was a PASS-equivalent label
 *                       ("HIRE"/"MUST_HIRE" for R1/R2, "SELECTED" for TechEd) — not to be confused
 *                       with AggregatedRow's own selectedCount, which is the *final*, downstream
 *                       funnel outcome across all rounds, not a single round's raw result
 * @param rejectedCount  interviews at this round whose raw result was a FAIL-equivalent label
 *                       ("REJECT"/"KNOWLEDGE_GAP" for R1/R2, "REJECTED"/"KNOWLEDGE_GAP" for TechEd)
 * @param statusCounts   raw label -> count, e.g. {"HIRE": 5, "MUST_HIRE": 2, "REJECT": 3,
 *                       "KNOWLEDGE_GAP": 1} — the detail behind selectedCount/rejectedCount
 */
public record RoundBreakdown(
        int interviews,
        int selectedCount,
        int rejectedCount,
        Map<String, Integer> statusCounts
) {
    public static final RoundBreakdown EMPTY = new RoundBreakdown(0, 0, 0, Map.of());
}
