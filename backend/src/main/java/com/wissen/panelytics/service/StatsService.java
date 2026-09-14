package com.wissen.panelytics.service;

import com.wissen.panelytics.domain.CandidateProfileBuilder;
import com.wissen.panelytics.domain.FinalOutcomeResolver;
import com.wissen.panelytics.domain.NextGateResolver;
import com.wissen.panelytics.domain.StatsAggregator;
import com.wissen.panelytics.domain.model.AggregatedRow;
import com.wissen.panelytics.domain.model.CandidateProfile;
import com.wissen.panelytics.domain.model.FinalOutcomeResult;
import com.wissen.panelytics.domain.model.FinalSelectSettings;
import com.wissen.panelytics.domain.model.GroupDimension;
import com.wissen.panelytics.domain.model.InterviewDetail;
import com.wissen.panelytics.domain.model.InterviewRow;
import com.wissen.panelytics.domain.model.Round;
import com.wissen.panelytics.persistence.entity.InterviewEntity;
import com.wissen.panelytics.persistence.entity.PanelistEntity;
import com.wissen.panelytics.persistence.repository.InterviewRepository;
import com.wissen.panelytics.persistence.repository.PanelistRepository;
import org.springframework.stereotype.Service;

import java.time.LocalDate;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * The seam between persistence and the domain core. Every view (the
 * funnel table, Group By Director/Skill, YTD/QTD/YTY, the Pending list)
 * calls this same {@link #computeStats} — one code path, so the numbers
 * behind each view can never quietly disagree.
 */
@Service
public class StatsService {

    private final InterviewRepository interviewRepository;
    private final PanelistRepository panelistRepository;
    private final ExcelUploadStore excelUploadStore;

    public StatsService(InterviewRepository interviewRepository, PanelistRepository panelistRepository,
                         ExcelUploadStore excelUploadStore) {
        this.interviewRepository = interviewRepository;
        this.panelistRepository = panelistRepository;
        this.excelUploadStore = excelUploadStore;
    }

    public record ComputedStats(
            List<AggregatedRow> rows,
            Map<String, CandidateProfile> profiles,
            Map<String, FinalOutcomeResult> decisions
    ) {
    }

    public ComputedStats computeStats(
            LocalDate from,
            LocalDate to,
            Set<GroupDimension> groupBy,
            FinalSelectSettings settings,
            boolean includePendingInRatios
    ) {
        List<InterviewRow> rows = loadRows(from, to);

        Map<String, CandidateProfile> profiles = CandidateProfileBuilder.build(rows);
        Map<String, FinalOutcomeResult> decisions = new HashMap<>();
        profiles.forEach((email, p) -> decisions.put(email, FinalOutcomeResolver.resolve(p, settings)));

        Map<String, String> panelistToDirector = groupBy.contains(GroupDimension.DIRECTOR)
                ? loadPanelistToDirectorMap()
                : Map.of();

        List<AggregatedRow> aggregated = StatsAggregator.aggregate(rows, profiles, decisions,
                new StatsAggregator.Options(groupBy, panelistToDirector, includePendingInRatios));

        return new ComputedStats(aggregated, profiles, decisions);
    }

    /**
     * The individual interviews behind one aggregated row — the row-expansion
     * drill-down (VERDICT_TABLE_SPEC.md §2). {@code panelist} (the raw email —
     * AggregatedRowResponse's {@code email}, not {@code name}), {@code interviewSets}
     * (AggregatedRowResponse's {@code interviewSets} — pass every value from that row,
     * empty/null means no filtering) and {@code round} should reconcile with the row
     * being expanded, so the returned list matches it: as many entries as its interview
     * count.
     */
    public List<InterviewDetail> getInterviewDetails(
            LocalDate from,
            LocalDate to,
            String panelist,
            List<String> interviewSets,
            Round round,
            FinalSelectSettings settings
    ) {
        List<InterviewRow> rows = loadRows(from, to);

        Map<String, CandidateProfile> profiles = CandidateProfileBuilder.build(rows);
        Map<String, FinalOutcomeResult> decisions = new HashMap<>();
        profiles.forEach((email, p) -> decisions.put(email, FinalOutcomeResolver.resolve(p, settings)));

        return rows.stream()
                .filter(r -> panelist == null || panelist.equals(r.panelist()))
                .filter(r -> interviewSets == null || interviewSets.isEmpty() || interviewSets.contains(r.skill()))
                .filter(r -> round == null || round == r.round())
                .map(r -> new InterviewDetail(
                        r.candidateName() == null || r.candidateName().isBlank() ? r.candidate() : r.candidateName(),
                        r.skill(), r.round(), r.interviewDate(), r.outcome(),
                        NextGateResolver.resolve(r, profiles.get(r.candidate()), decisions.get(r.candidate()))))
                .collect(Collectors.toList());
    }

    /**
     * Prefers the in-memory Excel upload session over the database — the
     * two are mutually exclusive sourcing paths today (nothing writes to
     * {@link InterviewRepository} until a live adapter exists), so "Excel
     * data present" always means "show the Excel data," per the product
     * decision in {@link ExcelUploadStore}.
     */
    private List<InterviewRow> loadRows(LocalDate from, LocalDate to) {
        if (excelUploadStore.hasData()) {
            return excelUploadStore.rows().stream()
                    .filter(r -> r.interviewDate() != null
                            && !r.interviewDate().isBefore(from)
                            && !r.interviewDate().isAfter(to))
                    .collect(Collectors.toList());
        }
        return interviewRepository.findByInterviewDateBetween(from, to).stream()
                .map(StatsService::toDomain)
                .collect(Collectors.toList());
    }

    private Map<String, String> loadPanelistToDirectorMap() {
        Map<String, String> map = new HashMap<>();
        for (PanelistEntity p : panelistRepository.findAll()) {
            if (p.getDirector() != null) {
                map.put(p.getName(), p.getDirector().getName());
            }
        }
        return map;
    }

    private static InterviewRow toDomain(InterviewEntity e) {
        return new InterviewRow(
                e.getPanelist(), e.getCandidate(), e.getCandidateName() == null ? "" : e.getCandidateName(),
                e.getSkill(), e.getRound(), e.getOutcome(), e.getInterviewDate(),
                e.getRawInterviewSetName(), e.getFinalStatusRaw() == null ? "" : e.getFinalStatusRaw(),
                e.isTechEdUnassigned(), e.getResultLabel());
    }
}
