package com.wissen.panelytics.persistence.entity;

import com.wissen.panelytics.domain.model.Round;
import com.wissen.panelytics.domain.model.RowOutcome;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;

import java.time.LocalDate;

/**
 * The persisted form of {@link com.wissen.panelytics.domain.model.InterviewRow}.
 * Deliberately denormalized (panelist/candidate/skill stored as plain
 * strings, not foreign keys) for v1 — matches the original tool's row
 * shape exactly and keeps ingestion simple; promote panelist/candidate to
 * proper foreign keys once the Director-mapping admin screen (Phase 2)
 * needs to join against them reliably.
 */
@Entity
@Table(name = "interviews", indexes = {
        @Index(name = "idx_interviews_candidate", columnList = "candidate"),
        @Index(name = "idx_interviews_panelist", columnList = "panelist"),
        @Index(name = "idx_interviews_date", columnList = "interview_date")
})
public class InterviewEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String panelist;

    @Column(nullable = false)
    private String candidate; // lowercased email — the join key

    private String candidateName;

    private String skill;

    @Enumerated(EnumType.STRING)
    private Round round;

    @Enumerated(EnumType.STRING)
    private RowOutcome outcome;

    @Column(name = "interview_date")
    private LocalDate interviewDate;

    private String rawInterviewSetName;

    private String finalStatusRaw;

    private boolean techEdUnassigned;

    /** Fine-grained raw status behind `outcome` — see domain.ResultStatusLabeler (e.g. "HIRE" vs "MUST_HIRE", both PASS). */
    private String resultLabel;

    /** "excel_upload" / "interview_ninja" / "zoho_recruit" — see DataSourceAdapter#sourceName(). */
    private String source;

    private Long uploadBatchId;

    // getters/setters

    public Long getId() {
        return id;
    }

    public String getPanelist() {
        return panelist;
    }

    public void setPanelist(String panelist) {
        this.panelist = panelist;
    }

    public String getCandidate() {
        return candidate;
    }

    public void setCandidate(String candidate) {
        this.candidate = candidate;
    }

    public String getCandidateName() {
        return candidateName;
    }

    public void setCandidateName(String candidateName) {
        this.candidateName = candidateName;
    }

    public String getSkill() {
        return skill;
    }

    public void setSkill(String skill) {
        this.skill = skill;
    }

    public Round getRound() {
        return round;
    }

    public void setRound(Round round) {
        this.round = round;
    }

    public RowOutcome getOutcome() {
        return outcome;
    }

    public void setOutcome(RowOutcome outcome) {
        this.outcome = outcome;
    }

    public LocalDate getInterviewDate() {
        return interviewDate;
    }

    public void setInterviewDate(LocalDate interviewDate) {
        this.interviewDate = interviewDate;
    }

    public String getRawInterviewSetName() {
        return rawInterviewSetName;
    }

    public void setRawInterviewSetName(String rawInterviewSetName) {
        this.rawInterviewSetName = rawInterviewSetName;
    }

    public String getFinalStatusRaw() {
        return finalStatusRaw;
    }

    public void setFinalStatusRaw(String finalStatusRaw) {
        this.finalStatusRaw = finalStatusRaw;
    }

    public boolean isTechEdUnassigned() {
        return techEdUnassigned;
    }

    public void setTechEdUnassigned(boolean techEdUnassigned) {
        this.techEdUnassigned = techEdUnassigned;
    }

    public String getResultLabel() {
        return resultLabel;
    }

    public void setResultLabel(String resultLabel) {
        this.resultLabel = resultLabel;
    }

    public String getSource() {
        return source;
    }

    public void setSource(String source) {
        this.source = source;
    }

    public Long getUploadBatchId() {
        return uploadBatchId;
    }

    public void setUploadBatchId(Long uploadBatchId) {
        this.uploadBatchId = uploadBatchId;
    }
}
