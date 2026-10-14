package com.wissen.panelytics.domain;

import com.wissen.panelytics.domain.model.CandidateProfile;
import com.wissen.panelytics.domain.model.FinalOutcome;
import com.wissen.panelytics.domain.model.FinalOutcomeResult;
import com.wissen.panelytics.domain.model.FinalSelectSettings;
import com.wissen.panelytics.domain.model.RowOutcome;

/**
 * Resolves each candidate to Selected, Rejected or Pending — the rule chain in
 * docs/FUNCTIONAL_SPEC.md (Final outcome). The first rule that applies wins:
 *
 * <ol>
 *   <li>Final Status contains "Joined" (if enabled) → Selected.</li>
 *   <li>A TechEd decision exists → TechEd is final, whether or not R2 data exists.</li>
 *   <li>R2 fallback (off by default): no TechEd decision → the R2 result is final.</li>
 *   <li>R2 failed → Rejected.</li>
 *   <li>R2 passed, no TechEd decision yet → Pending.</li>
 *   <li>R1 failed → Rejected.</li>
 *   <li>R1 passed, no R2 or TechEd yet → Pending.</li>
 *   <li>No round data → Pending.</li>
 * </ol>
 *
 * <p>Started as a port of the original tool's decideCandidateOutcome()
 * (panel_hit_ratio_tool.html, lines ~1908-1949). Two behaviours differ from that
 * original, both product decisions: an in-flight candidate (R1 or R2 pass with no
 * later decision yet) is Pending rather than Rejected, so it doesn't count as a loss
 * against the panelist who passed them; and a TechEd decision is always honored, so
 * the original's "TechEd toggled off, no R2 data" edge case no longer exists.
 */
public final class FinalOutcomeResolver {

    private FinalOutcomeResolver() {
    }

    public static FinalOutcomeResult resolve(CandidateProfile profile, FinalSelectSettings settings) {
        FinalOutcome outcome;
        String basis;
        boolean r2UsedAsFinal = false;

        if (settings.finalStatusJoined() && profile.finalStatusJoined) {
            outcome = FinalOutcome.SELECTED;
            basis = "Final Status: Joined";

        } else if (profile.techEdOutcome != null) {
            boolean pass = profile.techEdOutcome == RowOutcome.PASS;
            outcome = pass ? FinalOutcome.SELECTED : FinalOutcome.REJECTED;
            basis = "TechEd " + (pass ? "Select" : "Reject");

        } else if (settings.r2Fallback() && profile.r2Outcome != null) {
            boolean pass = profile.r2Outcome == RowOutcome.PASS;
            outcome = pass ? FinalOutcome.SELECTED : FinalOutcome.REJECTED;
            basis = "R2 " + (pass ? "Select" : "Reject");
            r2UsedAsFinal = true;

        } else if (profile.r2Outcome != null) {
            if (profile.r2Outcome == RowOutcome.FAIL) {
                outcome = FinalOutcome.REJECTED;
                basis = "R2 Reject";
            } else {
                outcome = FinalOutcome.PENDING;
                basis = "R2 Select — awaiting TechEd";
            }

        } else if (profile.r1Outcome != null) {
            if (profile.r1Outcome == RowOutcome.FAIL) {
                outcome = FinalOutcome.REJECTED;
                basis = "R1 Reject";
            } else {
                outcome = FinalOutcome.PENDING;
                basis = "R1 Select — awaiting R2";
            }

        } else {
            outcome = FinalOutcome.PENDING;
            basis = "No round data yet";
        }

        StringBuilder comments = new StringBuilder();
        if (profile.techEdRowExists && profile.techEdUnassigned) {
            append(comments, "TechEd interviewer name mismatch or not found");
        }
        if (r2UsedAsFinal && profile.r2Outcome == RowOutcome.PASS) {
            append(comments, "TechEd data not available; R2 result used as final");
        }
        if (profile.techEdConflict) {
            append(comments, "Multiple conflicting TechEd decisions found for this candidate");
        }
        if (!profile.techEdRowExists && profile.r2Outcome == RowOutcome.PASS && !r2UsedAsFinal) {
            append(comments, "No TechEd data available yet");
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
