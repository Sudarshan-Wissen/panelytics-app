-- PostgreSQL edition of db/h2/V2__add_result_label.sql (same SQL).

-- Fine-grained raw status behind `interviews.outcome` (see domain.ResultStatusLabeler) —
-- e.g. "HIRE" vs "MUST_HIRE" both resolve to outcome=PASS, but the per-round breakdown DTOs
-- (AggregatedRowResponse's r1/r2/techEd) report the label, not just the coarse outcome.
ALTER TABLE interviews ADD COLUMN result_label VARCHAR(30);
