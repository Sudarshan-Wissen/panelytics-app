package com.wissen.panelytics.domain.model;

import java.time.LocalDate;

/**
 * One normalized, already-cleaned interview row — the common shape every
 * DataSourceAdapter produces, regardless of whether it came from the Excel
 * upload, Interview Ninja, or Zoho. Everything downstream (profile
 * building, outcome resolution, aggregation) only ever sees this type, not
 * the raw source format.
 *
 * @param candidate         lowercased email — the join key, matching the
 *                          original tool's "all emails lowercased on
 *                          ingest" rule (PANELYTICS_CONTEXT.md §5)
 * @param finalStatusRaw    only populated on TECHED rows, from the TechEd
 *                          sheet's "Final Status" column
 * @param techEdUnassigned  true if this TECHED row's panelist is the
 *                          "Unassigned TechEd panelist" bucket (no R1/R2
 *                          row's Teched column pointed to a recognizable
 *                          panelist for this candidate)
 * @param resultLabel       the fine-grained raw status behind {@code outcome} — see
 *                          {@link com.wissen.panelytics.domain.ResultStatusLabeler} — e.g. "HIRE"
 *                          vs "MUST_HIRE" (both PASS), "REJECT" vs "KNOWLEDGE_GAP" (both FAIL) for
 *                          R1/R2, or "SELECTED"/"REJECTED"/"KNOWLEDGE_GAP" for TechEd
 */
public record InterviewRow(
        String panelist,
        String candidate,
        String candidateName,
        String skill,
        Round round,
        RowOutcome outcome,
        LocalDate interviewDate,
        String rawInterviewSetName,
        String finalStatusRaw,
        boolean techEdUnassigned,
        String resultLabel
) {
}
