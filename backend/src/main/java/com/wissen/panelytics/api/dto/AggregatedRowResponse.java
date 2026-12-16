package com.wissen.panelytics.api.dto;

import com.wissen.panelytics.config.SkillDisplayNameMapper;
import com.wissen.panelytics.domain.PanelistIdentityResolver;
import com.wissen.panelytics.domain.PassRateBenchmark;
import com.wissen.panelytics.domain.VerdictScorer;
import com.wissen.panelytics.domain.model.AggregatedRow;
import com.wissen.panelytics.domain.model.Round;
import com.wissen.panelytics.domain.model.Verdict;

import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.TreeMap;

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
 *
 * <p>{@code rounds} is the same idea for {@code round}: every distinct round this row's interviews
 * span, always populated (e.g. a Panelist-grouped row that only ever did R1 reports {@code ["R1"]},
 * not every round in the pipeline). {@code r1}/{@code r2}/{@code techEd} break this row down per
 * round regardless of grouping — see {@link RoundStatsResponse}.
 *
 * <p>{@code passRatePct}, {@code deviationPp}, {@code prMedianPct} and {@code verdict} follow
 * docs/FUNCTIONAL_SPEC.md: Deviation is the interview-weighted average of the row's per-round
 * deviations from each round's PRMedian, and {@code prMedianPct} the matching weighted PRMedian.
 * {@code panelCount}/{@code panelsBySkill} are distinct panelists overall and per display skill —
 * the capacity figures for Group By Skill and Director.
 */
public record AggregatedRowResponse(
        String name,
        String email,
        List<String> skills,
        List<String> interviewSets,
        String round,
        List<String> rounds,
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
        RoundStatsResponse r1,
        RoundStatsResponse r2,
        RoundStatsResponse techEd,
        Double deviationPp,
        Double prMedianPct,
        VerdictResponse verdict,
        int panelCount,
        Map<String, Integer> panelsBySkill
) {
    public static AggregatedRowResponse from(AggregatedRow row, PassRateBenchmark benchmark) {
        Verdict verdict = VerdictScorer.score(row, benchmark);
        PanelistIdentityResolver.Identity identity = PanelistIdentityResolver.resolve(row.panelist());
        List<String> skills = row.skills().stream()
                .flatMap(s -> SkillDisplayNameMapper.toDisplayNames(s).stream())
                .distinct()
                .toList();
        List<String> rounds = row.rounds().stream().map(Round::name).toList();
        return new AggregatedRowResponse(
                identity.name(), identity.email(), skills, row.skills(),
                row.round() == null ? null : row.round().name(), rounds, row.director(),
                row.interviews(), row.passes(), row.clearedR2(), row.clearedTechEd(),
                row.passRatePct(), row.downstreamRejectRatePct(), row.hitRatioPct(),
                row.selectedCount(), row.rejectedCount(), row.pendingCount(),
                RoundStatsResponse.from(Round.R1, row.r1(), benchmark),
                RoundStatsResponse.from(Round.R2, row.r2(), benchmark),
                RoundStatsResponse.from(Round.TECHED, row.techEd(), benchmark),
                Rounding.round1(verdict.deviation()), Rounding.round1(verdict.prMedian()),
                VerdictResponse.from(verdict), row.panelCount(), panelsByDisplaySkill(row.panelistsBySkill()));
    }

    /**
     * Distinct panelists per display skill. One raw skill can map to several display names, and
     * several raw skills to one, so the panelist sets are merged before they're counted.
     */
    private static Map<String, Integer> panelsByDisplaySkill(Map<String, Set<String>> panelistsByRawSkill) {
        Map<String, Set<String>> byDisplay = new TreeMap<>(String.CASE_INSENSITIVE_ORDER);
        panelistsByRawSkill.forEach((raw, panelists) -> {
            for (String display : SkillDisplayNameMapper.toDisplayNames(raw)) {
                byDisplay.computeIfAbsent(display, k -> new HashSet<>()).addAll(panelists);
            }
        });
        Map<String, Integer> counts = new LinkedHashMap<>();
        byDisplay.forEach((skill, panelists) -> counts.put(skill, panelists.size()));
        return counts;
    }
}
