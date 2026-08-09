package com.wissen.panelytics.domain.model;

/**
 * One row of the results table/API response, at whatever grouping
 * granularity was requested. Fields for dimensions not included in the
 * grouping are null (e.g. {@code round} is null when grouping by Director
 * + Skill only); funnel columns are null whenever ROUND isn't part of the
 * grouping, the same way the UI already renders "—" for a not-applicable
 * funnel cell.
 */
public record AggregatedRow(
        String panelist,
        String skill,
        Round round,
        String director,
        int interviews,
        int passes,
        Integer clearedR2,
        Integer clearedTechEd,
        double passRatePct,
        Double downstreamRejectRatePct,
        Double hitRatioPct,
        int selectedCount,
        int rejectedCount,
        int pendingCount
) {
}
