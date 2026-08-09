package com.wissen.panelytics.persistence.repository;

import com.wissen.panelytics.persistence.entity.DirectorEntity;
import org.springframework.data.jpa.repository.JpaRepository;

public interface DirectorRepository extends JpaRepository<DirectorEntity, Long> {
}
