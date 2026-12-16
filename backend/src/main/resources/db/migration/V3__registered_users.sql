-- Accounts created through self-service registration (panelytics.registration.*).
-- Accounts from PANELYTICS_USERS are not stored here; sign-in checks both.
-- username is the lower-cased email, so uniqueness is case-insensitive.
CREATE TABLE registered_users (
    id            BIGINT AUTO_INCREMENT PRIMARY KEY,
    username      VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(100) NOT NULL,
    created_at    TIMESTAMP    NOT NULL
);
