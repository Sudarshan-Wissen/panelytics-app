package com.wissen.panelytics.persistence.repository;

import com.wissen.panelytics.persistence.entity.PanelistEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

/** Panelists and their current director. Read by StatsService for Group By Director. */
public interface PanelistRepository extends JpaRepository<PanelistEntity, Long> {
    Optional<PanelistEntity> findByNameIgnoreCase(String name);
}
