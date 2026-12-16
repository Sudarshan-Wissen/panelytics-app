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
 * @param scheduledBy       the recruiter who scheduled this interview — the R1/R2 sheet's
 *                          "Scheduled By" column, trimmed; null when blank, when the column is
 *                          missing, and on TechEd rows (neither the TechEd sheet nor Zoho carries
 *                          it). Used only by recruiter analysis; panel stats ignore it.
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
        String resultLabel,
        String scheduledBy
) {
    /** A row with no recruiter — TechEd rows, Zoho rows, stored rows and most tests. */
    public InterviewRow(String panelist, String candidate, String candidateName, String skill, Round round,
                        RowOutcome outcome, LocalDate interviewDate, String rawInterviewSetName,
                        String finalStatusRaw, boolean techEdUnassigned, String resultLabel) {
        this(panelist, candidate, candidateName, skill, round, outcome, interviewDate, rawInterviewSetName,
                finalStatusRaw, techEdUnassigned, resultLabel, null);
    }
}
