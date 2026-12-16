package com.wissen.panelytics.domain.model;

import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * One row of the results table/API response, at whatever grouping
 * granularity was requested. Fields for dimensions not included in the
 * grouping are null (e.g. {@code round} is null when grouping by Director
 * + Skill only); funnel columns are null whenever ROUND isn't part of the
 * grouping, the same way the UI already renders "—" for a not-applicable
 * funnel cell.
 *
 * <p>{@code skill} follows that same rule (null unless SKILL is part of the
 * grouping) and is what the row-expansion drill-down filters by — see
 * {@code StatsService.getInterviewDetails}. {@code skills} is different: it's
 * always populated, with every distinct raw skill behind this row's
 * interviews — one entry when SKILL is part of the grouping (the same value
 * as {@code skill}), but potentially many when it isn't, since e.g. a single
 * panelist's interviews commonly span more than one skill. It exists purely
 * so the API can report "what skills does this row actually cover" even when
 * {@code skill} itself is null. {@code rounds} is the same idea for {@code round}: every distinct
 * round this row's interviews actually span, always populated.
 *
 * <p>{@code r1}/{@code r2}/{@code techEd} break this row's interviews down per round regardless of
 * grouping — see {@link RoundBreakdown}.
 *
 * <p>{@code panelCount} is the number of distinct panelists behind this row, and
 * {@code panelistsBySkill} the distinct panelists per raw skill — the capacity figures for Group By
 * Skill and Group By Director in docs/FUNCTIONAL_SPEC.md.
 */
public record AggregatedRow(
        String panelist,
        String skill,
        List<String> skills,
        Round round,
        List<Round> rounds,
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
        int pendingCount,
        RoundBreakdown r1,
        RoundBreakdown r2,
        RoundBreakdown techEd,
        int panelCount,
        Map<String, Set<String>> panelistsBySkill
) {
}
