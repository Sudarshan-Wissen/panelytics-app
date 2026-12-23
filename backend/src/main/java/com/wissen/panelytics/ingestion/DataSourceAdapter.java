package com.wissen.panelytics.ingestion;

import com.wissen.panelytics.domain.model.InterviewRow;

import java.util.List;

/**
 * One ingestion interface, multiple sources — the central move called out
 * in docs/archive/PRODUCTION_ARCHITECTURE_PLAN.md §2 and §6. {@link
 * ExcelUploadAdapter} is the only implementation today; {@link
 * InterviewNinjaAdapter} and {@link ZohoAdapter} are stubbed for Phase 4 so
 * that the domain, persistence, and reporting layers never need to change
 * when live API credentials land — they only ever depend on this
 * interface, never on a concrete adapter.
 *
 * <p>API-mode plug-in point: a scheduled ingestion job will call {@link #fetch()} on the live
 * adapters and persist the result through {@code persistence/}, where StatsService's database
 * path already reads it.
 */
public interface DataSourceAdapter {

    /**
     * @return every InterviewRow this source currently has available,
     * already cleaned and normalized (round/skill detected, result mapped,
     * emails lowercased) — ready to hand to CandidateProfileBuilder.
     */
    List<InterviewRow> fetch() throws IngestionException;

    /** A short, stable identifier stored on each ingested row's "source" column for audit/debugging. */
    String sourceName();
}
