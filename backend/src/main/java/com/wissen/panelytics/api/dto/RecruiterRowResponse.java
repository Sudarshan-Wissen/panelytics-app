package com.wissen.panelytics.api.dto;

import com.wissen.panelytics.domain.model.RecruiterRow;

/**
 * One row of the Recruiters tab (docs/PRD_RECRUITER_ANALYSIS.md §6–7) — see {@link RecruiterRow}
 * for what each count means. Rates are percentages rounded to one decimal place, null when their
 * denominator is zero. The five {@code status*} counts funnel every TechEd "Final Status" wording
 * into five groups (see RecruiterStatsAggregator.FinalStatusGroup); when
 * {@code finalStatusAvailable} is false the data carries no Final Status at all, so they are all
 * zero for want of data. {@code topDropOff} is R1, R2, TECHED or null. {@code interviewsPerHire}
 * is a plain ratio (Interviews ÷ Selected), not a percentage, also rounded to one decimal place and
 * null when nobody was selected.
 */
public record RecruiterRowResponse(
        String recruiter,
        boolean unassigned,
        int candidates,
        int interviews,
        int r1Interviews,
        int r2Interviews,
        int techEdInterviews,
        int r1Candidates,
        int r1Cleared,
        Double r1ClearRatePct,
        int r2Candidates,
        int r2Cleared,
        Double r2ClearRatePct,
        int techEdCandidates,
        int techEdSelected,
        Double techEdClearRatePct,
        int selected,
        int rejected,
        int pending,
        Double conversionRatePct,
        Double interviewsPerHire,
        boolean finalStatusAvailable,
        int statusJoined,
        int statusDroppedAfterSelect,
        int statusDocumentMismatch,
        int statusRejected,
        int statusInProgress,
        int rejectedAtR1,
        int rejectedAtR2,
        int rejectedAtTechEd,
        String topDropOff,
        int recruiterMismatches
) {
    public static RecruiterRowResponse from(RecruiterRow r) {
        return new RecruiterRowResponse(
                r.recruiter(),
                r.unassigned(),
                r.candidates(),
                r.interviews(),
                r.r1Interviews(),
                r.r2Interviews(),
                r.techEdInterviews(),
                r.r1Candidates(),
                r.r1Cleared(),
                Rounding.round1(r.r1ClearRatePct()),
                r.r2Candidates(),
                r.r2Cleared(),
                Rounding.round1(r.r2ClearRatePct()),
                r.techEdCandidates(),
                r.techEdSelected(),
                Rounding.round1(r.techEdClearRatePct()),
                r.selected(),
                r.rejected(),
                r.pending(),
                Rounding.round1(r.conversionRatePct()),
                Rounding.round1(r.interviewsPerHire()),
                r.finalStatusAvailable(),
                r.statusJoined(),
                r.statusDroppedAfterSelect(),
                r.statusDocumentMismatch(),
                r.statusRejected(),
                r.statusInProgress(),
                r.rejectedAtR1(),
                r.rejectedAtR2(),
                r.rejectedAtTechEd(),
                r.topDropOff() == null ? null : r.topDropOff().name(),
                r.recruiterMismatches());
    }
}
