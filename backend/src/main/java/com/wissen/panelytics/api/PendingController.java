package com.wissen.panelytics.api;

import com.wissen.panelytics.api.dto.PendingCandidateResponse;
import com.wissen.panelytics.domain.model.CandidateProfile;
import com.wissen.panelytics.domain.model.FinalOutcome;
import com.wissen.panelytics.domain.model.FinalOutcomeResult;
import com.wissen.panelytics.domain.model.FinalSelectSettings;
import com.wissen.panelytics.domain.model.GroupDimension;
import com.wissen.panelytics.service.StatsService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * The Pending-interviews view: which candidates have no terminal outcome
 * yet, so a manager can see exactly who's still "in flight" rather than
 * having them silently folded into a ratio somewhere. Pairs with the
 * {@code includePending} flag on {@link StatsController#getStats} — this
 * list is unaffected by that flag (Pending candidates always show up
 * here), the flag only controls whether they count in the ratio math.
 */
@RestController
public class PendingController {

    private final StatsService statsService;

    public PendingController(StatsService statsService) {
        this.statsService = statsService;
    }

    @GetMapping("/api/pending")
    public List<PendingCandidateResponse> getPending(
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to
    ) {
        LocalDate fromDate = from != null ? LocalDate.parse(from) : LocalDate.of(2000, 1, 1);
        LocalDate toDate = to != null ? LocalDate.parse(to) : LocalDate.now();

        StatsService.ComputedStats stats = statsService.computeStats(
                fromDate, toDate, Set.of(GroupDimension.PANELIST), FinalSelectSettings.defaults(), false);

        Map<String, CandidateProfile> profiles = stats.profiles();
        return stats.decisions().entrySet().stream()
                .filter(entry -> entry.getValue().outcome() == FinalOutcome.PENDING)
                .map(entry -> {
                    CandidateProfile p = profiles.get(entry.getKey());
                    FinalOutcomeResult d = entry.getValue();
                    return new PendingCandidateResponse(
                            entry.getKey(),
                            p == null ? "" : p.candidateName,
                            "", // panelist requires the raw rows, not just the profile — left for the UI to join if needed
                            "",
                            d.basis(),
                            d.comments());
                })
                .collect(Collectors.toList());
    }
}
