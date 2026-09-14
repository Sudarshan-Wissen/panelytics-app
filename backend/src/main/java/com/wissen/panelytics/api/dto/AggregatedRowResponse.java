package com.wissen.panelytics.api.dto;

import com.wissen.panelytics.config.SkillDisplayNameMapper;
import com.wissen.panelytics.domain.PanelistIdentityResolver;
import com.wissen.panelytics.domain.model.AggregatedRow;

import java.util.List;

/**
 * Thin API-facing view of AggregatedRow — kept separate from the domain type so the wire format can evolve independently.
 *
 * <p>{@code name}/{@code email} replace the old single {@code panelist} field — see
 * {@link PanelistIdentityResolver}; {@code email} (not {@code name}) is what the frontend must round-trip
 * back as the {@code panelist} filter on the row-expansion drill-down ({@code GET /api/stats/rows}), since
 * that's still what the domain layer matches interviews by.
 *
 * <p>{@code interviewSets} is the raw skill/Interview-Set-Name value(s) behind this row (see
 * {@link AggregatedRow#skills()}) — always populated regardless of grouping, and what the frontend must
 * round-trip back as the {@code skill} filter on the drill-down. {@code skills} is the same list run
 * through {@link SkillDisplayNameMapper} for display — a list because one row can genuinely span
 * multiple skills (grouped by Panelist alone, or a single Interview Set Name that itself names more
 * than one skill, e.g. "Power Apps and Power BI").
 */
public record AggregatedRowResponse(
        String name,
        String email,
        List<String> skills,
        List<String> interviewSets,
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
        PanelistIdentityResolver.Identity identity = PanelistIdentityResolver.resolve(row.panelist());
        List<String> skills = row.skills().stream()
                .flatMap(s -> SkillDisplayNameMapper.toDisplayNames(s).stream())
                .distinct()
                .toList();
        return new AggregatedRowResponse(
                identity.name(), identity.email(), skills, row.skills(),
                row.round() == null ? null : row.round().name(), row.director(),
                row.interviews(), row.passes(), row.clearedR2(), row.clearedTechEd(),
                row.passRatePct(), row.downstreamRejectRatePct(), row.hitRatioPct(),
                row.selectedCount(), row.rejectedCount(), row.pendingCount());
    }
}
