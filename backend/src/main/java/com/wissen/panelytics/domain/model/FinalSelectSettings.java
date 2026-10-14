package com.wissen.panelytics.domain.model;

/**
 * The "Final select criteria" toggles, per docs/FUNCTIONAL_SPEC.md (Final outcome).
 * Precedence: Final Status "Joined" (if enabled) beats a TechEd decision (always
 * honored when one exists), which beats R2 (only when the R2 fallback is enabled and
 * there's no TechEd decision for that candidate).
 *
 * <p>There is deliberately no TechEd toggle: a TechEd decision is always final when it
 * exists, even with no R2 data. The R2 fallback is off by default, so an R2 pass with
 * no TechEd decision yet stays Pending rather than counting as a final select.
 */
public record FinalSelectSettings(
        boolean r2Fallback,
        boolean finalStatusJoined
) {
    public static FinalSelectSettings defaults() {
        return new FinalSelectSettings(false, true);
    }
}
