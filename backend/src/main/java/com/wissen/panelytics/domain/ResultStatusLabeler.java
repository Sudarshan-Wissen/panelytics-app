package com.wissen.panelytics.domain;

/**
 * Extracts the fine-grained raw status label behind a row's PASS/FAIL {@link ResultMapper}
 * outcome — "HIRE" vs "MUST_HIRE" both resolve to PASS, "REJECT" vs "KNOWLEDGE_GAP" both resolve
 * to FAIL, but the round-breakdown DTOs (AggregatedRowResponse's r1/r2/techEd) report the actual
 * label, not just the coarse outcome. Deliberately separate from ResultMapper rather than folded
 * into it, so ResultMapper's own already-tested PASS/FAIL matching stays untouched.
 */
public final class ResultStatusLabeler {

    private ResultStatusLabeler() {
    }

    /**
     * R1/R2 sheet's "Result" column. Unlike ResultMapper's contains-style TechEd matching, this
     * sheet's values are exact ("HIRE", "MUST_HIRE", "REJECT", "KNOWLEDGE_GAP") — this returns
     * that same normalized label when recognized, or null (NA / unrecognized, mirroring
     * ResultMapper.mapR1R2Result's exclusion rule).
     */
    public static String r1r2Label(String rawResult) {
        if (rawResult == null || rawResult.isBlank()) return null;
        String normalized = rawResult.trim().toUpperCase();
        return switch (normalized) {
            case "HIRE", "MUST_HIRE", "REJECT", "KNOWLEDGE_GAP" -> normalized;
            default -> null;
        };
    }

    /**
     * TechEd sheet's "TechED Decision" column — free-text ("TechEd Reject", "TechED Select", ...),
     * so this classifies it the same contains-based way ResultMapper.mapTechEdDecision does, but
     * keeps KNOWLEDGE_GAP distinguishable from a plain REJECTED rather than collapsing both to FAIL.
     */
    public static String techEdLabel(String rawDecision) {
        if (rawDecision == null || rawDecision.isBlank()) return null;
        String upper = rawDecision.trim().toUpperCase();
        if (upper.contains("KG") || upper.contains("KNOWLEDGE")) return "KNOWLEDGE_GAP";
        if (upper.contains("REJECT")) return "REJECTED";
        if (upper.contains("SELECT")) return "SELECTED";
        return null;
    }
}
