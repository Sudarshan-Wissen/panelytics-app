package com.wissen.panelytics.persistence.repository;

import com.wissen.panelytics.persistence.entity.InterviewEntity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;

/**
 * Stored interviews: the database path StatsService falls back to when no Excel upload is
 * loaded. Empty until API-mode ingestion writes to it (the plug-in point for stored API data).
 */
public interface InterviewRepository extends JpaRepository<InterviewEntity, Long> {

    /**
     * The one query every date-range view (current filters, YTD, QTD, YTY)
     * ultimately calls, per docs/archive/PRODUCTION_ARCHITECTURE_PLAN.md §5 —
     * a plain BETWEEN on interview_date, with the StatsAggregator doing the
     * actual rollup in Java rather than in SQL for v1 (simplest correct
     * thing; move the GROUP BY into SQL if/when row volume makes the
     * in-memory aggregation slow).
     */
    @Query("select i from InterviewEntity i where i.interviewDate between :from and :to")
    List<InterviewEntity> findByInterviewDateBetween(@Param("from") LocalDate from, @Param("to") LocalDate to);

    List<InterviewEntity> findByUploadBatchId(Long uploadBatchId);
}
