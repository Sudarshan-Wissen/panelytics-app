package com.wissen.panelytics.api.dto;

import com.wissen.panelytics.config.SkillDisplayNameMapper;
import com.wissen.panelytics.domain.model.RecruiterCandidate;
import com.wissen.panelytics.domain.model.RowOutcome;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;

/**
 * One candidate in a Recruiters-tab row expansion. Round results are PASS, FAIL or null (no
 * interview in that round in the period); {@code finalOutcome} is SELECTED, REJECTED or PENDING.
 * {@code skills} are display names (see {@link SkillDisplayNameMapper}).
 */
public record RecruiterCandidateResponse(
        String candidate,
        String candidateName,
        List<String> skills,
        int interviews,
        String firstInterviewDate,
        String lastInterviewDate,
        String r1Result,
        String r2Result,
        String techEdResult,
        String finalOutcome,
        String basis,
        String finalStatus,
        boolean recruiterMismatch
) {
    public static RecruiterCandidateResponse from(RecruiterCandidate c) {
        Set<String> skills = new LinkedHashSet<>();
        c.skills().forEach(s -> skills.addAll(SkillDisplayNameMapper.toDisplayNames(s)));
        return new RecruiterCandidateResponse(
                c.candidate(),
                c.candidateName(),
                List.copyOf(skills),
                c.interviews(),
                c.firstInterviewDate() == null ? null : c.firstInterviewDate().toString(),
                c.lastInterviewDate() == null ? null : c.lastInterviewDate().toString(),
                name(c.r1Result()),
                name(c.r2Result()),
                name(c.techEdResult()),
                c.finalOutcome().name(),
                c.basis(),
                c.finalStatus(),
                c.recruiterMismatch());
    }

    private static String name(RowOutcome outcome) {
        return outcome == null ? null : outcome.name();
    }
}
