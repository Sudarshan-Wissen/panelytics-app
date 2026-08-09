package com.wissen.panelytics.domain.model;

/**
 * The result of a single interview row, after cleaning. Rows that map to
 * neither (NA results, TechEd "Scheduled" rows) never become an
 * InterviewRow at all — they're excluded entirely, as if the interview
 * never happened, per the owner's explicit rule (PANELYTICS_CONTEXT.md §6).
 */
public enum RowOutcome {
    PASS,
    FAIL
}
