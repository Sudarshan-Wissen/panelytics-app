package com.wissen.panelytics.domain.model;

/**
 * Per-interview status of the gate immediately after this row's round, shown
 * in the row-expansion drill-down (docs/archive/VERDICT_TABLE_SPEC.md §2). Deliberately a
 * 4-state enum, not a boolean: NA (this panelist didn't select the candidate
 * here, so there's no next gate to speak of — the "—" permanent-null
 * convention) is a different message from PENDING (selected here, but the
 * next round hasn't happened/been ingested yet — the "…" pending convention).
 */
public enum NextGateStatus {
    CLEARED,
    NOT_CLEARED,
    PENDING,
    NA
}
