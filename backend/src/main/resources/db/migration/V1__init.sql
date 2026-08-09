-- Core schema for Panelytics Phase 1/2 (see panelytics_production_architecture_plan.md §4).
-- Flat panelist->director mapping for v1; the plan flags a versioned
-- mapping (effective_from/effective_to) as a deliberate future upgrade
-- once year-on-year comparisons need to know "who this panelist reported
-- to at the time", not just today.

CREATE TABLE directors (
    id   BIGINT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(255) NOT NULL UNIQUE
);

CREATE TABLE panelists (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    name        VARCHAR(255) NOT NULL UNIQUE,
    active      BOOLEAN NOT NULL DEFAULT TRUE,
    director_id BIGINT REFERENCES directors(id)
);

CREATE TABLE upload_batches (
    id          BIGINT AUTO_INCREMENT PRIMARY KEY,
    filename    VARCHAR(500),
    uploaded_by VARCHAR(255),
    uploaded_at TIMESTAMP,
    row_count   INT,
    status      VARCHAR(50),
    source      VARCHAR(50)
);

CREATE TABLE interviews (
    id                     BIGINT AUTO_INCREMENT PRIMARY KEY,
    panelist               VARCHAR(255),
    candidate              VARCHAR(255) NOT NULL,
    candidate_name         VARCHAR(255),
    skill                  VARCHAR(255),
    round                  VARCHAR(20),
    outcome                VARCHAR(20),
    interview_date         DATE,
    raw_interview_set_name VARCHAR(500),
    final_status_raw       VARCHAR(255),
    tech_ed_unassigned     BOOLEAN NOT NULL DEFAULT FALSE,
    source                 VARCHAR(50),
    upload_batch_id        BIGINT REFERENCES upload_batches(id)
);

CREATE INDEX idx_interviews_candidate ON interviews (candidate);
CREATE INDEX idx_interviews_panelist ON interviews (panelist);
CREATE INDEX idx_interviews_date ON interviews (interview_date);

CREATE TABLE distribution_lists (
    id     BIGINT AUTO_INCREMENT PRIMARY KEY,
    name   VARCHAR(255) NOT NULL,
    emails VARCHAR(2000) NOT NULL, -- comma-separated for v1; normalize to a join table if per-recipient status is ever needed
    active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE report_runs (
    id            BIGINT AUTO_INCREMENT PRIMARY KEY,
    period_type   VARCHAR(20),
    period_start  DATE,
    period_end    DATE,
    generated_at  TIMESTAMP,
    recipients    VARCHAR(2000),
    status        VARCHAR(50),
    file_location VARCHAR(1000)
);
