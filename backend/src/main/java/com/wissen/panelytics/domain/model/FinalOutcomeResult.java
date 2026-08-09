package com.wissen.panelytics.domain.model;

/**
 * @param basis    human-readable explanation, e.g. "TechEd Select", "R2
 *                 Reject (not used)", "R1 Select — awaiting R2/TechEd"
 * @param comments semicolon-joined data-quality notes (mismatched TechEd
 *                 attribution, conflicting decisions, etc.) — surfaced in
 *                 the UI, same as the original tool's per-candidate comments
 */
public record FinalOutcomeResult(
        FinalOutcome outcome,
        String basis,
        String comments
) {
}
