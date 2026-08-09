package com.wissen.panelytics.domain.model;

/**
 * The candidate's resolved status. This is a genuine tri-state, unlike the
 * original tool's boolean `selected` flag — see FinalOutcomeResolver for why
 * PENDING exists and which cases changed from the original's implicit
 * "not selected" bucket.
 */
public enum FinalOutcome {
    SELECTED,
    REJECTED,
    PENDING
}
