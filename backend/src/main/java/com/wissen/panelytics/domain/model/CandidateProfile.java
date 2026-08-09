package com.wissen.panelytics.domain.model;

/**
 * One candidate's folded-together view across every R1/R2/TechEd row seen
 * for them. Mutable by design — CandidateProfileBuilder assembles it
 * incrementally the same way the original tool's buildCandidateProfiles()
 * did with a plain JS object.
 */
public class CandidateProfile {

    public final String candidate;
    public String candidateName = "";
    public RowOutcome r1Outcome;
    public RowOutcome r2Outcome;
    public RowOutcome techEdOutcome;
    public boolean techEdRowExists = false;
    public boolean techEdConflict = false;
    public boolean techEdUnassigned = false;
    public String finalStatusRaw = "";
    public boolean finalStatusJoined = false;

    public CandidateProfile(String candidate) {
        this.candidate = candidate;
    }
}
