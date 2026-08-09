package com.wissen.panelytics.domain;

import com.wissen.panelytics.domain.model.CandidateProfile;
import com.wissen.panelytics.domain.model.FinalOutcome;
import com.wissen.panelytics.domain.model.FinalOutcomeResult;
import com.wissen.panelytics.domain.model.FinalSelectSettings;
import com.wissen.panelytics.domain.model.RowOutcome;

/**
 * Port of the original tool's decideCandidateOutcome() (verbatim read from
 * panel_hit_ratio_tool.html, lines ~1908-1949), with ONE deliberate
 * behavior change — flagged in panelytics_production_architecture_plan.md
 * §5 — everything else preserved exactly:
 *
 * <p>A candidate who passed R1 with no R2/TechEd data at all yet is now
 * {@code PENDING}, not {@code REJECTED}. The original returned
 * {@code selected=false} for that case, which quietly counted still-in-
 * flight candidates as losses in each panelist's downstream-reject-rate.
 * Every other branch keeps its original terminal classification: an actual
 * R1/R2 Fail is still Rejected, and the "(not used)" settings branches
 * (real terminal data exists but current settings don't honor it as the
 * final signal) are still Rejected, not Pending, because the data itself
 * is terminal even if the current view doesn't use it.
 */
public final class FinalOutcomeResolver {

    private FinalOutcomeResolver() {
    }

    public static FinalOutcomeResult resolve(CandidateProfile profile, FinalSelectSettings settings) {
        FinalOutcome outcome;
        String basis;

        if (settings.finalStatusJoined() && profile.finalStatusJoined) {
            outcome = FinalOutcome.SELECTED;
            basis = "Final Status: Joined";

        } else if (settings.techEdSelect() && profile.techEdOutcome != null) {
            boolean pass = profile.techEdOutcome == RowOutcome.PASS;
            outcome = pass ? FinalOutcome.SELECTED : FinalOutcome.REJECTED;
            basis = "TechEd " + (pass ? "Select" : "Reject");

        } else if (settings.r2Fallback() && profile.techEdOutcome == null && profile.r2Outcome != null) {
            boolean pass = profile.r2Outcome == RowOutcome.PASS;
            outcome = pass ? FinalOutcome.SELECTED : FinalOutcome.REJECTED;
            basis = "R2 " + (pass ? "Select" : "Reject");

        } else if (profile.r2Outcome != null) {
            // R2 (or TechEd) data exists but isn't being honored as the
            // final signal under the current settings toggles. Real
            // terminal data, just not the one in effect right now — still
            // Rejected, not Pending. Matches the original exactly,
            // including the fact that it doesn't examine profile.techEdOutcome
            // here even if it exists but techEdSelect is off and r2Outcome
            // is also null — a pre-existing edge case in the original tool,
            // not something introduced or silently fixed by this port; see
            // the architecture plan before changing it.
            boolean pass = profile.r2Outcome == RowOutcome.PASS;
            outcome = FinalOutcome.REJECTED;
            basis = "R2 " + (pass ? "Select" : "Reject") + " (not used)";

        } else if (profile.r1Outcome != null) {
            if (profile.r1Outcome == RowOutcome.FAIL) {
                outcome = FinalOutcome.REJECTED;
                basis = "R1 Reject";
            } else {
                outcome = FinalOutcome.PENDING; // <-- the one intentional change; see class javadoc
                basis = "R1 Select — awaiting R2/TechEd";
            }

        } else {
            outcome = FinalOutcome.PENDING;
            basis = "No round data yet";
        }

        StringBuilder comments = new StringBuilder();
        if (profile.techEdRowExists && profile.techEdUnassigned) {
            append(comments, "TechEd interviewer name mismatch or not found");
        }
        if (!profile.techEdRowExists && profile.r2Outcome == RowOutcome.PASS) {
            append(comments, "TechEd data not available; R2 result used as final");
        }
        if (profile.techEdConflict) {
            append(comments, "Multiple conflicting TechEd decisions found for this candidate");
        }
        if (!profile.techEdRowExists && profile.r2Outcome == null && profile.r1Outcome == RowOutcome.PASS) {
            append(comments, "No R2 or TechEd data available yet");
        }

        return new FinalOutcomeResult(outcome, basis, comments.toString());
    }

    private static void append(StringBuilder sb, String text) {
        if (sb.length() > 0) sb.append("; ");
        sb.append(text);
    }
}
