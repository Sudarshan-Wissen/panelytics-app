package com.wissen.panelytics.api.dto;

/** One row in the Pending-interviews view — candidates with no terminal outcome yet. */
public record PendingCandidateResponse(
        String candidate,
        String candidateName,
        String panelist,
        String skill,
        String basis,
        String comments
) {
}
