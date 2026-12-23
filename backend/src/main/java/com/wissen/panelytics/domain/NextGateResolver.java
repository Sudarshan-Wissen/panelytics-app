package com.wissen.panelytics.domain;

import com.wissen.panelytics.domain.model.CandidateProfile;
import com.wissen.panelytics.domain.model.FinalOutcomeResult;
import com.wissen.panelytics.domain.model.InterviewRow;
import com.wissen.panelytics.domain.model.NextGateStatus;
import com.wissen.panelytics.domain.model.RowOutcome;

/**
 * Per-interview version of the round-aware rollup StatsAggregator already does for
 * clearedR2/clearedTechEd, used by the row-expansion drill-down (docs/archive/VERDICT_TABLE_SPEC.md §2):
 * R1's next gate is R2, R2's is TechEd, TechEd's is the resolved final outcome. A candidate
 * this panelist didn't select here has no next gate at all (NA), which is a different message
 * from "selected here, but the next round hasn't happened/been ingested yet" (PENDING).
 */
public final class NextGateResolver {

    private NextGateResolver() {
    }

    public static NextGateStatus resolve(InterviewRow row, CandidateProfile profile, FinalOutcomeResult decision) {
        if (row.outcome() == RowOutcome.FAIL) {
            return NextGateStatus.NA;
        }
        return switch (row.round()) {
            case R1 -> fromOutcome(profile == null ? null : profile.r2Outcome);
            case R2 -> fromOutcome(profile == null ? null : profile.techEdOutcome);
            case TECHED -> fromDecision(decision);
        };
    }

    private static NextGateStatus fromOutcome(RowOutcome nextRoundOutcome) {
        if (nextRoundOutcome == null) {
            return NextGateStatus.PENDING;
        }
        return nextRoundOutcome == RowOutcome.PASS ? NextGateStatus.CLEARED : NextGateStatus.NOT_CLEARED;
    }

    private static NextGateStatus fromDecision(FinalOutcomeResult decision) {
        if (decision == null) {
            return NextGateStatus.PENDING;
        }
        return switch (decision.outcome()) {
            case SELECTED -> NextGateStatus.CLEARED;
            case REJECTED -> NextGateStatus.NOT_CLEARED;
            case PENDING -> NextGateStatus.PENDING;
        };
    }
}
