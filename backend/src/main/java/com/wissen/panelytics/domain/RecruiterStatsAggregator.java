package com.wissen.panelytics.domain;

import com.wissen.panelytics.domain.model.CandidateProfile;
import com.wissen.panelytics.domain.model.FinalOutcomeResult;
import com.wissen.panelytics.domain.model.FinalSelectSettings;
import com.wissen.panelytics.domain.model.InterviewRow;
import com.wissen.panelytics.domain.model.RecruiterCandidate;
import com.wissen.panelytics.domain.model.RecruiterRow;
import com.wissen.panelytics.domain.model.Round;
import com.wissen.panelytics.domain.model.RowOutcome;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;

/**
 * Recruiter analysis (docs/PRD_RECRUITER_ANALYSIS.md): each candidate's interviews and final
 * outcome, credited to one recruiter.
 *
 * <p><b>Attribution (v1, product decision 14 Dec 2026):</b> a candidate belongs to the recruiter
 * in "Scheduled By" on their earliest R1 row, for every interview and their final result. That is
 * worked out over all loaded data, not just the selected period, so a candidate keeps their R1
 * recruiter in later periods. Blank on that row → the next R1 row with a value; no R1 at all
 * (e.g. the R1 was NA and dropped at ingestion) → the earliest R2 row with a value; nothing →
 * "Unassigned". The 90-day recruiter lock in the PRD is deliberately deferred to phase 2.
 *
 * <p>Outcomes deliberately reuse {@link CandidateProfileBuilder} and {@link FinalOutcomeResolver}
 * unchanged, over the same in-period rows panel stats use, so Selected / Rejected / Pending here
 * always reconcile with the panel view and the Pending tab.
 */
public final class RecruiterStatsAggregator {

    public static final String UNASSIGNED = "Unassigned";

    /**
     * Values in "Scheduled By" that mean "no recruiter", not a person. The real Interview Ninja
     * export writes "Not Scheduled" on about one row in six (Book 35.xlsx); without this they
     * would aggregate into a recruiter row named "Not Scheduled". Product decision, 15 Dec 2026:
     * such a row counts as blank, so the candidate takes the recruiter from another of their
     * rows and only falls back to {@link #UNASSIGNED} when no row names one.
     */
    private static final Set<String> NOT_A_RECRUITER = Set.of("not scheduled", "unassigned", "n/a", "na", "-");

    /**
     * How a TechEd "Final Status" reads on the Recruiters tab. Deliberately scoped to recruiter
     * analysis: panel analytics keeps using Final Status only through the unchanged
     * "contains Joined means Selected" rule in {@link FinalOutcomeResolver}.
     *
     * <p>The groups span both the real export's vocabulary (Joined, Select Drop, No Show,
     * Teched Reject, CR1 Reject, Client Feedback Awaited) and the sample workbook's
     * (Offer Extended, Offer Declined, Documents Not Matched), so one list covers both.
     */
    public enum FinalStatusGroup {
        /** The candidate started: "Joined". */
        JOINED,
        /** Selected but never started: "Select Drop", "No Show", "Offer Declined". */
        DROPPED_AFTER_SELECT,
        /** Paperwork failed: "Documents Not Matched". */
        DOCUMENT_MISMATCH,
        /** Any rejection: "Teched Reject", "CR1 Reject". */
        REJECTED,
        /** Still moving: "Offer Extended", "Client Feedback Awaited", anything unrecognised. */
        IN_PROGRESS,
        /** No Final Status on the row. */
        NONE
    }

    private RecruiterStatsAggregator() {
    }

    /** Case-insensitive keyword match, so "TechEd Reject" and "Teched Reject" land in the same group. */
    public static FinalStatusGroup classifyFinalStatus(String rawFinalStatus) {
        if (rawFinalStatus == null || rawFinalStatus.isBlank()) return FinalStatusGroup.NONE;
        String s = rawFinalStatus.toLowerCase(Locale.ROOT);
        if (s.contains("joined")) return FinalStatusGroup.JOINED;
        if (s.contains("document")) return FinalStatusGroup.DOCUMENT_MISMATCH;
        if (s.contains("drop") || s.contains("no show") || s.contains("declined")) {
            return FinalStatusGroup.DROPPED_AFTER_SELECT;
        }
        if (s.contains("reject")) return FinalStatusGroup.REJECTED;
        return FinalStatusGroup.IN_PROGRESS;
    }

    /**
     * Who each candidate belongs to. Recruiter names are grouped case- and whitespace-insensitively
     * (the key); the display name is the first spelling seen.
     *
     * @param recruiterKeyByCandidate candidate email → recruiter key; absent means Unassigned
     */
    public record Attribution(Map<String, String> recruiterKeyByCandidate, Map<String, String> displayNameByKey) {

        /** The candidate's recruiter key, or null for Unassigned. */
        public String keyOf(String candidate) {
            return recruiterKeyByCandidate.get(candidate);
        }

        public String displayName(String key) {
            return key == null ? UNASSIGNED : displayNameByKey.getOrDefault(key, key);
        }
    }

    /**
     * Grouping key for a recruiter name: trimmed, inner whitespace collapsed, lowercased. Null
     * for blank and for the {@link #NOT_A_RECRUITER} placeholders.
     */
    public static String normalize(String recruiter) {
        if (recruiter == null || recruiter.isBlank()) return null;
        String key = recruiter.trim().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
        return NOT_A_RECRUITER.contains(key) ? null : key;
    }

    /** Works out each candidate's recruiter from every loaded row (not just the selected period). */
    public static Attribution attribute(List<InterviewRow> allRows) {
        Map<String, String> displayNameByKey = new LinkedHashMap<>();
        Map<String, List<IndexedRow>> byCandidate = new LinkedHashMap<>();
        for (int i = 0; i < allRows.size(); i++) {
            InterviewRow row = allRows.get(i);
            String key = normalize(row.scheduledBy());
            if (key != null) displayNameByKey.putIfAbsent(key, row.scheduledBy().trim().replaceAll("\\s+", " "));
            byCandidate.computeIfAbsent(row.candidate(), c -> new ArrayList<>()).add(new IndexedRow(i, row));
        }

        Map<String, String> keyByCandidate = new HashMap<>();
        byCandidate.forEach((candidate, rows) -> {
            String key = firstScheduler(rows, Round.R1);
            if (key == null) key = firstScheduler(rows, Round.R2);
            if (key != null) keyByCandidate.put(candidate, key);
        });
        return new Attribution(keyByCandidate, displayNameByKey);
    }

    /** The first non-blank scheduler on this round's rows, earliest date first, then sheet order; undated last. */
    private static String firstScheduler(List<IndexedRow> rows, Round round) {
        return rows.stream()
                .filter(r -> r.row().round() == round)
                .sorted(Comparator.comparing((IndexedRow r) -> r.row().interviewDate(),
                                Comparator.nullsLast(Comparator.naturalOrder()))
                        .thenComparingInt(IndexedRow::index))
                .map(r -> normalize(r.row().scheduledBy()))
                .filter(Objects::nonNull)
                .findFirst()
                .orElse(null);
    }

    private record IndexedRow(int index, InterviewRow row) {
    }

    /**
     * One row per recruiter, most candidates first, name second, Unassigned always last.
     *
     * @param periodRows            the rows in the selected period — the same rows panel stats use
     * @param finalStatusAvailable  whether any loaded TechEd row carries a Final Status; when not,
     *                              Joined and Offer Declined are null rather than a misleading 0
     */
    public static List<RecruiterRow> aggregate(List<InterviewRow> periodRows, Attribution attribution,
                                               FinalSelectSettings settings, boolean includePending,
                                               boolean finalStatusAvailable) {
        Map<String, CandidateProfile> profiles = CandidateProfileBuilder.build(periodRows);
        Map<String, Acc> accs = new LinkedHashMap<>();

        for (InterviewRow row : periodRows) {
            String key = attribution.keyOf(row.candidate());
            Acc acc = accs.computeIfAbsent(accKey(key), k -> new Acc(key));
            switch (row.round()) {
                case R1 -> acc.r1Interviews++;
                case R2 -> acc.r2Interviews++;
                case TECHED -> acc.techEdInterviews++;
            }
            if (isMismatch(row, key)) acc.mismatches++;
        }

        for (CandidateProfile profile : profiles.values()) {
            Acc acc = accs.get(accKey(attribution.keyOf(profile.candidate)));
            acc.candidates++;
            if (profile.r1Outcome != null) {
                acc.r1Candidates++;
                if (profile.r1Outcome == RowOutcome.PASS) acc.r1Cleared++;
            }
            if (profile.r2Outcome != null) {
                acc.r2Candidates++;
                if (profile.r2Outcome == RowOutcome.PASS) acc.r2Cleared++;
            }
            if (profile.techEdOutcome != null) {
                acc.techEdCandidates++;
                if (profile.techEdOutcome == RowOutcome.PASS) acc.techEdSelected++;
            }

            FinalOutcomeResult decision = FinalOutcomeResolver.resolve(profile, settings);
            switch (decision.outcome()) {
                case SELECTED -> acc.selected++;
                case PENDING -> acc.pending++;
                case REJECTED -> {
                    acc.rejected++;
                    Round at = rejectedAt(profile);
                    if (at == Round.R1) acc.rejectedAtR1++;
                    else if (at == Round.R2) acc.rejectedAtR2++;
                    else if (at == Round.TECHED) acc.rejectedAtTechEd++;
                }
            }

            switch (classifyFinalStatus(profile.finalStatusRaw)) {
                case JOINED -> acc.statusJoined++;
                case DROPPED_AFTER_SELECT -> acc.statusDroppedAfterSelect++;
                case DOCUMENT_MISMATCH -> acc.statusDocumentMismatch++;
                case REJECTED -> acc.statusRejected++;
                case IN_PROGRESS -> acc.statusInProgress++;
                case NONE -> { }
            }
        }

        return accs.values().stream()
                .map(acc -> acc.toRow(attribution.displayName(acc.key), includePending, finalStatusAvailable))
                .sorted(Comparator.comparing(RecruiterRow::unassigned)
                        .thenComparing(RecruiterRow::candidates, Comparator.reverseOrder())
                        .thenComparing(RecruiterRow::recruiter, String.CASE_INSENSITIVE_ORDER))
                .toList();
    }

    /**
     * The candidates behind one recruiter row, most recent interview first.
     *
     * @param recruiterKey {@link #normalize normalized} recruiter name, or null for Unassigned
     */
    public static List<RecruiterCandidate> candidates(List<InterviewRow> periodRows, Attribution attribution,
                                                      FinalSelectSettings settings, String recruiterKey) {
        Map<String, List<InterviewRow>> rowsByCandidate = new LinkedHashMap<>();
        for (InterviewRow row : periodRows) {
            if (!Objects.equals(attribution.keyOf(row.candidate()), recruiterKey)) continue;
            rowsByCandidate.computeIfAbsent(row.candidate(), c -> new ArrayList<>()).add(row);
        }

        Map<String, CandidateProfile> profiles = CandidateProfileBuilder.build(
                rowsByCandidate.values().stream().flatMap(List::stream).toList());

        List<RecruiterCandidate> out = new ArrayList<>();
        rowsByCandidate.forEach((candidate, rows) -> {
            CandidateProfile profile = profiles.get(candidate);
            FinalOutcomeResult decision = FinalOutcomeResolver.resolve(profile, settings);
            Set<String> skills = new LinkedHashSet<>();
            LocalDate first = null;
            LocalDate last = null;
            boolean mismatch = false;
            for (InterviewRow r : rows) {
                if (r.skill() != null && !r.skill().isBlank()) skills.add(r.skill());
                LocalDate d = r.interviewDate();
                if (d != null && (first == null || d.isBefore(first))) first = d;
                if (d != null && (last == null || d.isAfter(last))) last = d;
                if (isMismatch(r, recruiterKey)) mismatch = true;
            }
            out.add(new RecruiterCandidate(candidate, profile.candidateName, List.copyOf(skills), rows.size(),
                    first, last, profile.r1Outcome, profile.r2Outcome, profile.techEdOutcome,
                    decision.outcome(), decision.basis(), profile.finalStatusRaw, mismatch));
        });
        out.sort(Comparator.comparing(RecruiterCandidate::lastInterviewDate,
                Comparator.nullsLast(Comparator.reverseOrder())));
        return out;
    }

    /** True when any loaded TechEd row carries a Final Status (so Joined / Offer Declined mean something). */
    public static boolean finalStatusAvailable(List<InterviewRow> allRows) {
        return allRows.stream().anyMatch(r -> r.round() == Round.TECHED
                && r.finalStatusRaw() != null && !r.finalStatusRaw().isBlank());
    }

    private static boolean isMismatch(InterviewRow row, String recruiterKey) {
        String scheduler = normalize(row.scheduledBy());
        return recruiterKey != null && scheduler != null && !scheduler.equals(recruiterKey);
    }

    /**
     * The round whose fail decided a Rejected outcome, in the resolver's own precedence: TechEd is
     * final when it exists, then R2, then R1.
     */
    private static Round rejectedAt(CandidateProfile p) {
        if (p.techEdOutcome != null) return p.techEdOutcome == RowOutcome.FAIL ? Round.TECHED : null;
        if (p.r2Outcome == RowOutcome.FAIL) return Round.R2;
        if (p.r1Outcome == RowOutcome.FAIL) return Round.R1;
        return null;
    }

    /** LinkedHashMap keys can't be null; Unassigned gets a key no normalized name can equal. */
    private static String accKey(String recruiterKey) {
        return recruiterKey == null ? "\u0000unassigned" : recruiterKey;
    }

    private static Double rate(int numerator, int denominator) {
        return denominator == 0 ? null : 100.0 * numerator / denominator;
    }

    private static final class Acc {
        final String key;
        int candidates;
        int r1Interviews, r2Interviews, techEdInterviews;
        int r1Candidates, r1Cleared, r2Candidates, r2Cleared, techEdCandidates, techEdSelected;
        int selected, rejected, pending;
        int rejectedAtR1, rejectedAtR2, rejectedAtTechEd;
        int statusJoined, statusDroppedAfterSelect, statusDocumentMismatch, statusRejected, statusInProgress;
        int mismatches;

        Acc(String key) {
            this.key = key;
        }

        RecruiterRow toRow(String displayName, boolean includePending, boolean finalStatusAvailable) {
            Round topDropOff = null;
            int most = 0;
            // Strictly greater, in pipeline order: a tie stays with the earlier round.
            if (rejectedAtR1 > most) { topDropOff = Round.R1; most = rejectedAtR1; }
            if (rejectedAtR2 > most) { topDropOff = Round.R2; most = rejectedAtR2; }
            if (rejectedAtTechEd > most) { topDropOff = Round.TECHED; }

            int interviews = r1Interviews + r2Interviews + techEdInterviews;
            // Every interview counts, including those of candidates who were rejected or are still
            // pending: they are the panel time this book cost. Pending is deliberately not a switch
            // here, unlike Conversion Rate; the denominator is Selected either way.
            Double interviewsPerHire = selected == 0 ? null : (double) interviews / selected;

            return new RecruiterRow(
                    displayName,
                    key == null,
                    candidates,
                    interviews,
                    r1Interviews,
                    r2Interviews,
                    techEdInterviews,
                    r1Candidates,
                    r1Cleared,
                    rate(r1Cleared, r1Candidates),
                    r2Candidates,
                    r2Cleared,
                    rate(r2Cleared, r2Candidates),
                    techEdCandidates,
                    techEdSelected,
                    rate(techEdSelected, techEdCandidates),
                    selected,
                    rejected,
                    pending,
                    rate(selected, selected + rejected + (includePending ? pending : 0)),
                    interviewsPerHire,
                    finalStatusAvailable,
                    statusJoined,
                    statusDroppedAfterSelect,
                    statusDocumentMismatch,
                    statusRejected,
                    statusInProgress,
                    rejectedAtR1,
                    rejectedAtR2,
                    rejectedAtTechEd,
                    topDropOff,
                    mismatches);
        }
    }
}
