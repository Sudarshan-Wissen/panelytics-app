package com.wissen.panelytics.domain.model;

/**
 * One recruiter's hiring funnel for a period — a row of the Recruiters tab
 * (docs/PRD_RECRUITER_ANALYSIS.md §6). Every count is per candidate except the interview counts.
 * Rates are percentages, null when their denominator is zero.
 *
 * @param recruiter          display name as written in "Scheduled By", or {@code "Unassigned"}
 * @param candidates         candidates credited to this recruiter with at least one interview in the period
 * @param r1Candidates       of those, candidates with an R1 result in the period (likewise R2, TechEd)
 * @param r1Cleared          candidates whose folded R1 result is a pass (any fail in the round = fail)
 * @param conversionRatePct  Selected ÷ (Selected + Rejected), plus Pending in the denominator when
 *                           the caller asked to include pending
 * @param interviewsPerHire  Interviews ÷ Selected: panel interviews spent, across every candidate in
 *                           this recruiter's book for the period, per candidate finally selected. A
 *                           plain ratio, not a percentage; the Include pending toggle does not touch
 *                           it. Null when nobody was selected
 * @param finalStatusAvailable whether any loaded TechEd row carries a Final Status at all; false
 *                           for TechEd from Zoho or a sheet without the column, where the five
 *                           status counts below are all zero because the data is absent, not
 *                           because nothing happened
 * @param statusJoined       candidates whose TechEd Final Status funnels to each group — see
 *                           {@link com.wissen.panelytics.domain.RecruiterStatsAggregator.FinalStatusGroup}
 * @param rejectedAtR1       Rejected candidates whose deciding fail was R1 (likewise R2, TechEd)
 * @param topDropOff         the round with the most Rejected candidates, ties to the earlier round;
 *                           null when nobody was rejected
 * @param recruiterMismatches interviews in the period whose "Scheduled By" names someone other
 *                           than the candidate's recruiter
 */
public record RecruiterRow(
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
        Round topDropOff,
        int recruiterMismatches
) {
}
