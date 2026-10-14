package com.wissen.panelytics.api.dto;

import com.wissen.panelytics.config.SkillDisplayNameMapper;
import com.wissen.panelytics.domain.PanelistIdentityResolver;
import com.wissen.panelytics.service.StatsService;

import java.util.List;

/**
 * One row of the Pending tab (docs/FUNCTIONAL_SPEC.md) — a candidate with no final outcome yet,
 * the panelist who passed them in the latest round they passed, and how long they've waited.
 *
 * @param lastRoundPassed  R1 or R2
 * @param daysWaiting      days since that interview, or null when it has no date
 * @param basis            why the candidate is Pending, e.g. "R2 Select — awaiting TechEd"
 */
public record PendingCandidateResponse(
        String candidate,
        String candidateName,
        String panelistName,
        String panelistEmail,
        String skill,
        List<String> skills,
        String lastRoundPassed,
        String lastInterviewDate,
        Long daysWaiting,
        String basis,
        String comments
) {
    public static PendingCandidateResponse from(StatsService.PendingCandidate p) {
        PanelistIdentityResolver.Identity panelist = PanelistIdentityResolver.resolve(p.panelist());
        return new PendingCandidateResponse(
                p.candidate(),
                p.candidateName(),
                panelist.name(),
                panelist.email(),
                p.skill(),
                SkillDisplayNameMapper.toDisplayNames(p.skill()),
                p.lastRoundPassed() == null ? null : p.lastRoundPassed().name(),
                p.lastInterviewDate() == null ? null : p.lastInterviewDate().toString(),
                p.daysWaiting(),
                p.basis(),
                p.comments());
    }
}
