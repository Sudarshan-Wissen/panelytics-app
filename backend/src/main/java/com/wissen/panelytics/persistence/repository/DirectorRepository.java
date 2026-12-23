package com.wissen.panelytics.persistence.repository;

import com.wissen.panelytics.persistence.entity.DirectorEntity;
import org.springframework.data.jpa.repository.JpaRepository;

/** Directors for the panelist-to-director mapping. Dormant until the director API or the admin screen writes to it. */
public interface DirectorRepository extends JpaRepository<DirectorEntity, Long> {
}
