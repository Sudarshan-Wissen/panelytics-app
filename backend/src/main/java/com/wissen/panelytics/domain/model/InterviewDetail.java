package com.wissen.panelytics.domain.model;

import java.time.LocalDate;

/** One interview, as shown in the row-expansion drill-down behind an AggregatedRow (docs/archive/VERDICT_TABLE_SPEC.md §2). */
public record InterviewDetail(
        String candidate,
        String skill,
        Round round,
        LocalDate interviewDate,
        RowOutcome outcome,
        NextGateStatus nextGateStatus
) {
}
