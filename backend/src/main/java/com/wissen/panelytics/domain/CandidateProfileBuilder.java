package com.wissen.panelytics.domain;

import com.wissen.panelytics.domain.model.CandidateProfile;
import com.wissen.panelytics.domain.model.InterviewRow;
import com.wissen.panelytics.domain.model.RowOutcome;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Direct port of the original tool's buildCandidateProfiles() (verbatim
 * read from panel_hit_ratio_tool.html, lines ~1871-1906 at the time of
 * this port) — one profile per candidate email, folding every R1/R2/TechEd
 * row for that candidate into a single outcome per round. A candidate is
 * "Fail" for a round if any row for that round says Fail, even if another
 * row for the same round says Pass — matching the original's OR-of-fails
 * behavior exactly.
 */
public final class CandidateProfileBuilder {

    private CandidateProfileBuilder() {
    }

    public static Map<String, CandidateProfile> build(List<InterviewRow> rows) {
        Map<String, CandidateProfile> profiles = new LinkedHashMap<>();

        for (InterviewRow r : rows) {
            CandidateProfile p = profiles.computeIfAbsent(r.candidate(), CandidateProfile::new);

            switch (r.round()) {
                case R1 -> p.r1Outcome = combine(p.r1Outcome, r.outcome());
                case R2 -> p.r2Outcome = combine(p.r2Outcome, r.outcome());
                case TECHED -> {
                    if (p.techEdRowExists && p.techEdOutcome != null && p.techEdOutcome != r.outcome()) {
                        p.techEdConflict = true;
                    }
                    p.techEdOutcome = combine(p.techEdOutcome, r.outcome());
                    p.techEdRowExists = true;
                    if (r.techEdUnassigned()) p.techEdUnassigned = true;
                    if (r.candidateName() != null && !r.candidateName().isBlank() && p.candidateName.isEmpty()) {
                        p.candidateName = r.candidateName();
                    }
                    if (r.finalStatusRaw() != null && !r.finalStatusRaw().isBlank() && p.finalStatusRaw.isEmpty()) {
                        p.finalStatusRaw = r.finalStatusRaw();
                    }
                }
            }
        }

        for (CandidateProfile p : profiles.values()) {
            p.finalStatusJoined = p.finalStatusRaw.toLowerCase(Locale.ROOT).contains("joined");
        }
        return profiles;
    }

    private static RowOutcome combine(RowOutcome existing, RowOutcome incoming) {
        return (existing == RowOutcome.FAIL || incoming == RowOutcome.FAIL) ? RowOutcome.FAIL : RowOutcome.PASS;
    }
}
