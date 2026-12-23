package com.wissen.panelytics.persistence.repository;

import com.wissen.panelytics.persistence.entity.UploadBatchEntity;
import org.springframework.data.jpa.repository.JpaRepository;

/** Ingestion-run audit trail. Dormant until API-mode ingestion records a batch per run. */
public interface UploadBatchRepository extends JpaRepository<UploadBatchEntity, Long> {
}
