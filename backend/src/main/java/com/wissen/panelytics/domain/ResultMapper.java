package com.wissen.panelytics.domain;

import com.wissen.panelytics.domain.model.RowOutcome;

import java.util.Optional;
import java.util.Set;

/**
 * Implements the Result → Pass/Fail/Excluded mapping documented in
 * PANELYTICS_CONTEXT.md §5 (Data model). An empty result means "exclude
 * this row entirely" — NA on the R1/R2 sheet, or "Scheduled"/anything
 * unrecognized on the TechEd sheet — matching the original tool's rule
 * that excluded rows are treated as if the interview never happened.
 */
public final class ResultMapper {

    private static final Set<String> PASS_RESULTS = Set.of("HIRE", "MUST_HIRE");
    private static final Set<String> FAIL_RESULTS = Set.of("REJECT", "KNOWLEDGE_GAP");

    private ResultMapper() {
    }

    /** R1/R2 sheet's "Result" column. */
    public static Optional<RowOutcome> mapR1R2Result(String rawResult) {
        if (rawResult == null || rawResult.isBlank()) return Optional.empty();
        String normalized = rawResult.trim().toUpperCase();
        if (PASS_RESULTS.contains(normalized)) return Optional.of(RowOutcome.PASS);
        if (FAIL_RESULTS.contains(normalized)) return Optional.of(RowOutcome.FAIL);
        return Optional.empty();
    }

    /**
     * TechEd sheet's "TechED Decision" column. Contains-match rather than
     * exact, per PANELYTICS_CONTEXT.md §5: "Decision mapping: contains
     * SELECT → Pass; contains REJECT/KG/KNOWLEDGE → Fail; Scheduled or
     * anything else → excluded."
     */
    public static Optional<RowOutcome> mapTechEdDecision(String rawDecision) {
        if (rawDecision == null || rawDecision.isBlank()) return Optional.empty();
        String upper = rawDecision.trim().toUpperCase();
        if (upper.contains("SELECT")) return Optional.of(RowOutcome.PASS);
        if (upper.contains("REJECT") || upper.contains("KG") || upper.contains("KNOWLEDGE")) return Optional.of(RowOutcome.FAIL);
        return Optional.empty();
    }
}
