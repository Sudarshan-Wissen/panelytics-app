package com.wissen.panelytics.service;

import com.wissen.panelytics.domain.model.InterviewRow;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Holds the most recently uploaded Excel workbook's parsed rows in memory
 * for this backend process — deliberately not persisted to the database.
 * Product decision: Excel upload is a session-based preview path (upload a
 * file, see that file's numbers); the database is reserved for live API
 * ingestion (Interview Ninja / Zoho, Phase 4) once those adapters exist. A
 * new upload replaces the previous one outright, and a backend restart
 * clears this entirely.
 */
@Component
public class ExcelUploadStore {

    private final AtomicLong batchIdSequence = new AtomicLong();

    private volatile List<InterviewRow> rows = List.of();
    private volatile String filename;
    private volatile Instant uploadedAt;

    public synchronized long replace(String filename, List<InterviewRow> rows) {
        this.filename = filename;
        this.uploadedAt = Instant.now();
        this.rows = List.copyOf(rows);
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
}
