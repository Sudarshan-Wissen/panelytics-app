package com.wissen.panelytics.ingestion;

import com.wissen.panelytics.domain.model.InterviewRow;

import java.util.List;

/**
 * Phase 4 (docs/ROADMAP.md, phase 4) — R1/R2 live from
 * Interview Ninja. Not implemented: no API access yet (per the original
 * request — "Currently I don't have access to those APIs"). Kept here,
 * already wired to the same {@link DataSourceAdapter} interface as {@link
 * ExcelUploadAdapter}, so that when credentials exist this is the only
 * class that needs writing — nothing in the domain, persistence, or API
 * layers changes.
 *
 * <p>Expected shape once implemented: authenticate (API key or OAuth,
 * whichever Interview Ninja issues), call its interview-results endpoint
 * for a date range, map its response fields onto InterviewRow using the
 * same RoundDetector/SkillExtractor/ResultMapper the Excel adapter uses,
 * so both sources agree on what counts as a Pass/Fail/Round/Skill.
 *
 * <p>API-mode plug-in point (dormant): activated by implementing {@link #fetch()} and calling it
 * from the scheduled ingestion job that stores rows in PostgreSQL ({@code InterviewEntity},
 * one {@code UploadBatchEntity} per run). Note docs/FUNCTIONAL_SPEC.md now expects R1/R2 to
 * arrive as a weekly emailed Excel report rather than an API, in which case this adapter reads
 * that attachment instead.
 */
public class InterviewNinjaAdapter implements DataSourceAdapter {

    @Override
    public String sourceName() {
        return "interview_ninja";
    }

    @Override
    public List<InterviewRow> fetch() throws IngestionException {
        throw new UnsupportedOperationException(
                "InterviewNinjaAdapter is a Phase 4 stub — no API credentials configured yet. " +
                "Use ExcelUploadAdapter until Interview Ninja API access is available.");
    }
}
