package com.wissen.panelytics.service;

import com.wissen.panelytics.domain.model.InterviewRow;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.Objects;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Holds the most recently uploaded Excel workbook's parsed rows in memory
 * for this backend process — deliberately not persisted to the database.
 * Product decision: Excel upload is a session-based preview path (upload a
 * file, see that file's numbers); the database is reserved for live API
 * ingestion (Interview Ninja / Zoho, Phase 4) once those adapters exist. A
 * new upload replaces the previous one outright, and a backend restart
 * clears this entirely.
 *
 * <p>When panelytics.ingestion.default-workbook is set, {@link DefaultWorkbookLoader}
 * fills this at startup so the dashboard isn't empty; {@link #isDefaultWorkbook()}
 * tells the two apart, and the first real upload replaces it like any other.
 */
@Component
public class ExcelUploadStore {

    private final AtomicLong batchIdSequence = new AtomicLong();

    private volatile List<InterviewRow> rows = List.of();
    private volatile String filename;
    private volatile Instant uploadedAt;
    private volatile boolean defaultWorkbook;

    public long replace(String filename, List<InterviewRow> rows) {
        return replace(filename, rows, false);
    }

    public synchronized long replace(String filename, List<InterviewRow> rows, boolean defaultWorkbook) {
        this.filename = filename;
        this.uploadedAt = Instant.now();
        this.rows = List.copyOf(rows);
        this.defaultWorkbook = defaultWorkbook;
        return batchIdSequence.incrementAndGet();
    }

    public List<InterviewRow> rows() {
        return rows;
    }

    public boolean hasData() {
        return !rows.isEmpty();
    }

    public String filename() {
        return filename;
    }

    public Instant uploadedAt() {
        return uploadedAt;
    }

    /** True while the rows are the startup default workbook rather than a user upload. */
    public boolean isDefaultWorkbook() {
        return defaultWorkbook;
    }

    /** Earliest interview date in the held rows, or null when none has a date. */
    public LocalDate earliestInterviewDate() {
        return rows.stream().map(InterviewRow::interviewDate).filter(Objects::nonNull)
                .min(Comparator.naturalOrder()).orElse(null);
    }

    /** Latest interview date in the held rows, or null when none has a date. */
    public LocalDate latestInterviewDate() {
        return rows.stream().map(InterviewRow::interviewDate).filter(Objects::nonNull)
                .max(Comparator.naturalOrder()).orElse(null);
    }
}
