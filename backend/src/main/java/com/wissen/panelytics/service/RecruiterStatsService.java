package com.wissen.panelytics.service;

import com.wissen.panelytics.domain.RecruiterStatsAggregator;
import com.wissen.panelytics.domain.model.FinalSelectSettings;
import com.wissen.panelytics.domain.model.InterviewRow;
import com.wissen.panelytics.domain.model.RecruiterCandidate;
import com.wissen.panelytics.domain.model.RecruiterRow;
import com.wissen.panelytics.persistence.repository.InterviewRepository;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.List;

/**
 * Recruiter analysis (docs/PRD_RECRUITER_ANALYSIS.md) — a sibling of {@link StatsService} that
 * reads the same source (the in-memory Excel upload, else the database) and filters the period
 * the same way, so its candidates and outcomes reconcile with the panel view. Panel stats never
 * call into this class.
 *
 * <p>Each candidate's recruiter is worked out from every loaded row, not just the period, so a
 * candidate keeps the recruiter from their R1 even when that R1 is outside the period.
 */
@Service
public class RecruiterStatsService {

    private final InterviewRepository interviewRepository;
    private final ExcelUploadStore excelUploadStore;

    public RecruiterStatsService(InterviewRepository interviewRepository, ExcelUploadStore excelUploadStore) {
        this.interviewRepository = interviewRepository;
        this.excelUploadStore = excelUploadStore;
    }

    public List<RecruiterRow> getRecruiterStats(LocalDate from, LocalDate to, FinalSelectSettings settings,
                                                boolean includePending) {
        List<InterviewRow> all = loadAllRows();
        return RecruiterStatsAggregator.aggregate(inPeriod(all, from, to), RecruiterStatsAggregator.attribute(all),
                settings, includePending, RecruiterStatsAggregator.finalStatusAvailable(all));
    }

    /**
     * @param recruiter a recruiter name as the stats rows show it (matched case-insensitively), or
     *                  {@link RecruiterStatsAggregator#UNASSIGNED}
     */
    public List<RecruiterCandidate> getRecruiterCandidates(LocalDate from, LocalDate to, String recruiter,
                                                           FinalSelectSettings settings) {
        List<InterviewRow> all = loadAllRows();
        String key = RecruiterStatsAggregator.UNASSIGNED.equalsIgnoreCase(recruiter.trim())
                ? null
                : RecruiterStatsAggregator.normalize(recruiter);
        return RecruiterStatsAggregator.candidates(inPeriod(all, from, to), RecruiterStatsAggregator.attribute(all),
                settings, key);
    }

    private List<InterviewRow> loadAllRows() {
        if (excelUploadStore.hasData()) {
            return excelUploadStore.rows();
        }
        return interviewRepository.findAll().stream().map(StatsService::toDomain).toList();
    }

    /** The same filter as StatsService.loadRows: dated rows inside [from, to]; undated rows drop out. */
    private static List<InterviewRow> inPeriod(List<InterviewRow> rows, LocalDate from, LocalDate to) {
        return rows.stream()
                .filter(r -> r.interviewDate() != null
                        && !r.interviewDate().isBefore(from)
                        && !r.interviewDate().isAfter(to))
                .toList();
    }
}
