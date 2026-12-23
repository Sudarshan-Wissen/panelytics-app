package com.wissen.panelytics.persistence.entity;

import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

import java.time.Instant;

/**
 * Audit trail for every ingestion run — per the architecture plan's note
 * that this matters "once this data is influencing decisions about a
 * specific panelist's training or removal" (§4).
 *
 * <p>Dormant: Excel uploads stay in memory (ExcelUploadStore) and never create one. API-mode
 * plug-in point: each scheduled ingestion run records one batch here, and the scheduled
 * report can cite the batch it was built from.
 */
@Entity
@Table(name = "upload_batches")
public class UploadBatchEntity {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private String filename;

    private String uploadedBy;

    private Instant uploadedAt;

    private int rowCount;

    private String status; // e.g. "COMPLETED", "FAILED"

    private String source; // matches DataSourceAdapter#sourceName()

    public Long getId() {
        return id;
    }

    public String getFilename() {
        return filename;
    }

    public void setFilename(String filename) {
        this.filename = filename;
    }

    public String getUploadedBy() {
        return uploadedBy;
    }

    public void setUploadedBy(String uploadedBy) {
        this.uploadedBy = uploadedBy;
    }

    public Instant getUploadedAt() {
        return uploadedAt;
    }

    public void setUploadedAt(Instant uploadedAt) {
        this.uploadedAt = uploadedAt;
    }

    public int getRowCount() {
        return rowCount;
    }

    public void setRowCount(int rowCount) {
        this.rowCount = rowCount;
    }

    public String getStatus() {
        return status;
    }

    public void setStatus(String status) {
        this.status = status;
    }

    public String getSource() {
        return source;
    }

    public void setSource(String source) {
        this.source = source;
    }
}
