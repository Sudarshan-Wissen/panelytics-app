package com.wissen.panelytics.domain;

import com.wissen.panelytics.domain.model.AggregatedRow;
import com.wissen.panelytics.domain.model.CandidateProfile;
import com.wissen.panelytics.domain.model.FinalOutcome;
import com.wissen.panelytics.domain.model.FinalOutcomeResult;
import com.wissen.panelytics.domain.model.GroupDimension;
import com.wissen.panelytics.domain.model.InterviewRow;
import com.wissen.panelytics.domain.model.Round;
import com.wissen.panelytics.domain.model.RoundBreakdown;
import com.wissen.panelytics.domain.model.RowOutcome;

import java.util.ArrayList;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Generalized port of the original tool's aggregate() (verbatim read from
 * panel_hit_ratio_tool.html, lines ~1951-2030). The original only ever
 * grouped by (Panelist, Skill, Round); this version accepts any subset of
 * {PANELIST, SKILL, ROUND, DIRECTOR} so the same math backs both the
 * existing funnel table and the new Group By Director / Group By Skill
 * views, per docs/archive/PRODUCTION_ARCHITECTURE_PLAN.md §5.
 *
 * <p>Funnel columns (clearedR2/clearedTechEd) only mean something when
 * ROUND is part of the grouping — null otherwise, matching the "—"
 * not-applicable funnel cell in the existing UI.
 *
 * <p>Pass rows are counted per occurrence, not deduplicated per candidate,
 * matching the original's plain-array {@code passRows.push(...)} — a
 * candidate interviewed twice by the same panelist in the same
 * skill/round (a data-quality situation, not the common case) counts
 * twice, exactly as it did before this port.
 */
public final class StatsAggregator {

    private StatsAggregator() {
    }

    /**
     * @param panelistToDirector      panelist name/email (as it appears on
     *                                InterviewRow.panelist()) → director name;
     *                                unmapped panelists roll up under "Unassigned"
     * @param includePendingInRatios  the Pending-interviews checkbox: whether
     *                                Pending candidates count in the Hit Ratio /
     *                                Downstream Reject % denominator (default:
     *                                false — excluded, not treated as a loss)
     */
    public record Options(
            Set<GroupDimension> groupBy,
            Map<String, String> panelistToDirector,
            boolean includePendingInRatios
    ) {
        public static Options defaultFunnel() {
            return new Options(Set.of(GroupDimension.PANELIST, GroupDimension.SKILL, GroupDimension.ROUND),
                    Map.of(), false);
        }
    }

    public static List<AggregatedRow> aggregate(
            List<InterviewRow> rows,
            Map<String, CandidateProfile> profiles,
            Map<String, FinalOutcomeResult> decisions,
            Options options
    ) {
        Set<GroupDimension> groupBy = options.groupBy();
        boolean roundGrouped = groupBy.contains(GroupDimension.ROUND);

        Map<String, Bucket> buckets = new LinkedHashMap<>();

        for (InterviewRow r : rows) {
            String skill = (r.skill() == null || r.skill().isBlank()) ? "Unspecified" : r.skill();
            String director = options.panelistToDirector().getOrDefault(r.panelist(), "Unassigned");

            String key = String.join("||",
                    groupBy.contains(GroupDimension.PANELIST) ? r.panelist() : "",
                    groupBy.contains(GroupDimension.SKILL) ? skill : "",
                    groupBy.contains(GroupDimension.ROUND) ? r.round().name() : "",
                    groupBy.contains(GroupDimension.DIRECTOR) ? director : ""
            );

            Bucket bucket = buckets.computeIfAbsent(key, k -> new Bucket(
                    groupBy.contains(GroupDimension.PANELIST) ? r.panelist() : null,
                    groupBy.contains(GroupDimension.SKILL) ? skill : null,
                    groupBy.contains(GroupDimension.ROUND) ? r.round() : null,
                    groupBy.contains(GroupDimension.DIRECTOR) ? director : null
            ));

            bucket.total++;
            bucket.skills.add(skill);
            bucket.rounds.add(r.round());
            bucket.panelists.add(r.panelist());
            bucket.panelistsBySkill.computeIfAbsent(skill, k -> new LinkedHashSet<>()).add(r.panelist());
            if (r.outcome() == RowOutcome.PASS) bucket.passRows.add(r.candidate());

            RoundAccumulator acc = bucket.roundBreakdown.computeIfAbsent(r.round(), k -> new RoundAccumulator());
            acc.interviews++;
            if (r.outcome() == RowOutcome.PASS) {
                acc.passes++;
                FinalOutcomeResult decision = decisions.get(r.candidate());
                if (decision != null) {
                    switch (decision.outcome()) {
                        case SELECTED -> acc.finalSelected++;
                        case REJECTED -> acc.finalRejected++;
                        case PENDING -> acc.finalPending++;
                    }
                }
                if (clearedNextGate(r.round(), profiles.get(r.candidate()), decision)) acc.clearedNext++;
            } else {
                acc.rejects++;
            }
            if (r.resultLabel() != null) {
                acc.statusCounts.merge(r.resultLabel(), 1, Integer::sum);
            }
        }

        List<AggregatedRow> out = new ArrayList<>();

        for (Bucket b : buckets.values()) {
            int passCount = b.passRows.size();
            double passRate = b.total == 0 ? 0 : round1(100.0 * passCount / b.total);

            Integer clearedR2 = null, clearedTechEd = null;
            if (roundGrouped) {
                clearedR2 = (b.round == Round.R1) ? 0 : null;
                clearedTechEd = (b.round == Round.R1 || b.round == Round.R2) ? 0 : null;
                for (String candidate : b.passRows) {
                    CandidateProfile p = profiles.get(candidate);
                    if (p == null) continue;
                    if (clearedR2 != null && p.r2Outcome == RowOutcome.PASS) clearedR2++;
                    if (clearedTechEd != null && p.techEdOutcome == RowOutcome.PASS) clearedTechEd++;
                }
            }

            int selected = 0, rejected = 0, pending = 0;
            for (String candidate : b.passRows) {
                FinalOutcomeResult d = decisions.get(candidate);
                if (d == null) continue;
                switch (d.outcome()) {
                    case SELECTED -> selected++;
                    case REJECTED -> rejected++;
                    case PENDING -> pending++;
                }
            }

            int denom = options.includePendingInRatios() ? (selected + rejected + pending) : (selected + rejected);
            int lossesForDenom = rejected + (options.includePendingInRatios() ? pending : 0);
            Double downstreamPct = denom == 0 ? null : round1(100.0 * lossesForDenom / denom);
            Double hitPct = denom == 0 ? null : round1(100.0 * selected / denom);

            out.add(new AggregatedRow(
                    b.panelist, b.skill, List.copyOf(b.skills), b.round, List.copyOf(b.rounds), b.director,
                    b.total, passCount, clearedR2, clearedTechEd,
                    passRate, downstreamPct, hitPct,
                    selected, rejected, pending,
                    toBreakdown(b.roundBreakdown.get(Round.R1)),
                    toBreakdown(b.roundBreakdown.get(Round.R2)),
                    toBreakdown(b.roundBreakdown.get(Round.TECHED)),
                    b.panelists.size(),
                    copyOf(b.panelistsBySkill)
            ));
        }

        return out;
    }

    /**
     * Whether a candidate passed at {@code round} went on to clear the very next gate: R2 for an
     * R1 pass, TechEd for an R2 pass, a final Selected for a TechEd pass. Same rule as
     * {@link NextGateResolver}, counted here so the Verdict's Downstream input can be built per round.
     */
    private static boolean clearedNextGate(Round round, CandidateProfile profile, FinalOutcomeResult decision) {
        return switch (round) {
            case R1 -> profile != null && profile.r2Outcome == RowOutcome.PASS;
            case R2 -> profile != null && profile.techEdOutcome == RowOutcome.PASS;
            case TECHED -> decision != null && decision.outcome() == FinalOutcome.SELECTED;
        };
    }

    private static Map<String, Set<String>> copyOf(Map<String, Set<String>> panelistsBySkill) {
        Map<String, Set<String>> copy = new LinkedHashMap<>();
        panelistsBySkill.forEach((skill, panelists) -> copy.put(skill, Set.copyOf(panelists)));
        return copy;
    }

    private static double round1(double n) {
        return Math.round(n * 10) / 10.0;
    }

    private static RoundBreakdown toBreakdown(RoundAccumulator acc) {
        if (acc == null) return RoundBreakdown.EMPTY;
        return new RoundBreakdown(acc.interviews, acc.passes, acc.rejects, Map.copyOf(acc.statusCounts),
                acc.finalSelected, acc.finalRejected, acc.finalPending, acc.clearedNext);
    }

    private static final class Bucket {
        final String panelist, skill, director;
        final Round round;
        int total = 0;
        final List<String> passRows = new ArrayList<>();
        final Set<String> skills = new LinkedHashSet<>();
        final Set<Round> rounds = new LinkedHashSet<>();
        final Set<String> panelists = new LinkedHashSet<>();
        final Map<String, Set<String>> panelistsBySkill = new LinkedHashMap<>();
        final Map<Round, RoundAccumulator> roundBreakdown = new EnumMap<>(Round.class);

        Bucket(String panelist, String skill, Round round, String director) {
            this.panelist = panelist;
            this.skill = skill;
            this.round = round;
            this.director = director;
        }
    }

    /** Per-round tally within one bucket — see AggregatedRow's r1/r2/techEd. */
    private static final class RoundAccumulator {
        int interviews = 0;
        int passes = 0;
        int rejects = 0;
        int finalSelected = 0;
        int finalRejected = 0;
        int finalPending = 0;
        int clearedNext = 0;
        final Map<String, Integer> statusCounts = new LinkedHashMap<>();
    }
}
