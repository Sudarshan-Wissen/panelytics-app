package com.wissen.panelytics.api.dto;

import com.wissen.panelytics.config.SkillDisplayNameMapper;
import com.wissen.panelytics.domain.model.InterviewDetail;

import java.util.List;

/**
 * Thin API-facing view of InterviewDetail — the row-expansion drill-down list (docs/archive/VERDICT_TABLE_SPEC.md §2).
 *
 * <p>{@code skill} stays the raw extracted skill; {@code skills} is the same value through
 * {@link SkillDisplayNameMapper} — see AggregatedRowResponse's javadoc for why the raw value is kept
 * and why this is a list rather than a single name (named {@code skills} to match that DTO).
 */
public record InterviewDetailResponse(
        String candidate,
        String skill,
        List<String> skills,
        String round,
        String interviewDate,
        String outcome,
        String nextGateStatus
) {
    public static InterviewDetailResponse from(InterviewDetail d) {
        return new InterviewDetailResponse(
                d.candidate(), d.skill(), SkillDisplayNameMapper.toDisplayNames(d.skill()), d.round().name(),
                d.interviewDate() == null ? null : d.interviewDate().toString(),
                d.outcome().name(), d.nextGateStatus().name());
    }
}
