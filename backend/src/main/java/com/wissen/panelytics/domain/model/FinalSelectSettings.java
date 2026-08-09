package com.wissen.panelytics.domain.model;

/**
 * The "Final select criteria" toggles from the original sidebar, unchanged.
 * Precedence: Final Status "Joined" (if enabled) beats TechEd (if enabled
 * and data exists), which beats R2 (if enabled, and only used when there's
 * no TechEd data at all for that candidate).
 */
public record FinalSelectSettings(
        boolean techEdSelect,
        boolean r2Fallback,
        boolean finalStatusJoined
) {
    public static FinalSelectSettings defaults() {
        return new FinalSelectSettings(true, true, true);
    }
}
