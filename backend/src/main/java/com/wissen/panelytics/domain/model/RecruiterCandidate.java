package com.wissen.panelytics.domain.model;

import java.time.LocalDate;
import java.util.List;

/**
 * One candidate behind a recruiter row — the Recruiters tab's row expansion.
 *
 * @param skills             raw skills from the candidate's interviews in the period, in order seen
 * @param r1Result           folded R1 result in the period, null when there was no R1 (likewise R2, TechEd)
 * @param basis              why the final outcome is what it is, from {@link FinalOutcomeResult#basis()}
 * @param recruiterMismatch  true when any of the candidate's interviews in the period was
 *                           scheduled by someone other than their recruiter
 */
public record RecruiterCandidate(
        String candidate,
        String candidateName,
        List<String> skills,
        int interviews,
        LocalDate firstInterviewDate,
        LocalDate lastInterviewDate,
        RowOutcome r1Result,
        RowOutcome r2Result,
        RowOutcome techEdResult,
        FinalOutcome finalOutcome,
        String basis,
        String finalStatus,
        boolean recruiterMismatch
) {
}
