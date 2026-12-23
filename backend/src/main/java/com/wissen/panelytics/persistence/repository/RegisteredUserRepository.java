package com.wissen.panelytics.persistence.repository;

import com.wissen.panelytics.persistence.entity.RegisteredUserEntity;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

/** Accounts created through self-service registration (see RegistrationService). */
public interface RegisteredUserRepository extends JpaRepository<RegisteredUserEntity, Long> {
    Optional<RegisteredUserEntity> findByUsername(String username);
}
