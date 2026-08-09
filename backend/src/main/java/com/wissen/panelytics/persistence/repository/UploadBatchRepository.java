package com.wissen.panelytics.persistence.repository;

import com.wissen.panelytics.persistence.entity.UploadBatchEntity;
import org.springframework.data.jpa.repository.JpaRepository;

public interface UploadBatchRepository extends JpaRepository<UploadBatchEntity, Long> {
}
