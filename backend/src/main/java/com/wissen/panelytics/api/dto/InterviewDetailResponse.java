package com.wissen.panelytics.api.dto;

import com.wissen.panelytics.domain.model.InterviewDetail;

/** Thin API-facing view of InterviewDetail — the row-expansion drill-down list (VERDICT_TABLE_SPEC.md §2). */
public record InterviewDetailResponse(
        String candidate,
        String skill,
        String round,
        String interviewDate,
        String outcome,
        String nextGateStatus
) {
    public static InterviewDetailResponse from(InterviewDetail d) {
        return new InterviewDetailResponse(
                d.candidate(), d.skill(), d.round().name(),
                d.interviewDate() == null ? null : d.interviewDate().toString(),
                d.outcome().name(), d.nextGateStatus().name());
    }
}
