package com.wissen.panelytics.persistence.repository;

import com.wissen.panelytics.persistence.entity.PanelistEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface PanelistRepository extends JpaRepository<PanelistEntity, Long> {
    Optional<PanelistEntity> findByNameIgnoreCase(String name);
}
