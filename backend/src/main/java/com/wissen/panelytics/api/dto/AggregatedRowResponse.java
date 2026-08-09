package com.wissen.panelytics.api.dto;

import com.wissen.panelytics.domain.model.AggregatedRow;

/** Thin API-facing view of AggregatedRow — kept separate from the domain type so the wire format can evolve independently. */
public record AggregatedRowResponse(
        String panelist,
        String skill,
        String round,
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
    public static AggregatedRowResponse from(AggregatedRow row) {
        return new AggregatedRowResponse(
                row.panelist(), row.skill(), row.round() == null ? null : row.round().name(), row.director(),
                row.interviews(), row.passes(), row.clearedR2(), row.clearedTechEd(),
                row.passRatePct(), row.downstreamRejectRatePct(), row.hitRatioPct(),
                row.selectedCount(), row.rejectedCount(), row.pendingCount());
    }
}
