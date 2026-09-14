package com.wissen.panelytics.api.dto;

import com.wissen.panelytics.domain.model.RoundBreakdown;

import java.util.Map;

/**
 * Thin API-facing view of RoundBreakdown — one round's (R1/R2/TechEd) slice of an
 * AggregatedRowResponse, always present (interviews:0 when this row has none at that round).
 * See RoundBreakdown's javadoc for what selectedCount/rejectedCount/statusCounts mean.
 */
public record RoundStatsResponse(
        int interviews,
        int selectedCount,
        int rejectedCount,
        Map<String, Integer> statusCounts
) {
    public static RoundStatsResponse from(RoundBreakdown b) {
        return new RoundStatsResponse(b.interviews(), b.selectedCount(), b.rejectedCount(), b.statusCounts());
    }
}
