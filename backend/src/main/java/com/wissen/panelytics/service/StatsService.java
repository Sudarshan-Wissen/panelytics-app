package com.wissen.panelytics.service;

import com.wissen.panelytics.domain.CandidateProfileBuilder;
import com.wissen.panelytics.domain.FinalOutcomeResolver;
import com.wissen.panelytics.domain.StatsAggregator;
import com.wissen.panelytics.domain.model.AggregatedRow;
import com.wissen.panelytics.domain.model.CandidateProfile;
import com.wissen.panelytics.domain.model.FinalOutcomeResult;
import com.wissen.panelytics.domain.model.FinalSelectSettings;
import com.wissen.panelytics.domain.model.GroupDimension;
import com.wissen.panelytics.domain.model.InterviewRow;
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

    public StatsService(InterviewRepository interviewRepository, PanelistRepository panelistRepository) {
        this.interviewRepository = interviewRepository;
        this.panelistRepository = panelistRepository;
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
        List<InterviewRow> rows = interviewRepository.findByInterviewDateBetween(from, to).stream()
                .map(StatsService::toDomain)
                .collect(Collectors.toList());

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
                e.isTechEdUnassigned());
    }
}
