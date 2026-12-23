-- PostgreSQL edition of db/h2/V3__registered_users.sql: BIGSERIAL for the H2 AUTO_INCREMENT.

-- Accounts created through self-service registration (panelytics.registration.*).
-- Accounts from PANELYTICS_USERS are not stored here; sign-in checks both.
-- username is the lower-cased email, so uniqueness is case-insensitive.
CREATE TABLE registered_users (
    id            BIGSERIAL PRIMARY KEY,
    username      VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(100) NOT NULL,
    created_at    TIMESTAMP    NOT NULL
);
