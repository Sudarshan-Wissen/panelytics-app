package com.wissen.panelytics.api;

import com.wissen.panelytics.api.dto.PendingCandidateResponse;
import com.wissen.panelytics.domain.model.FinalSelectSettings;
import com.wissen.panelytics.service.StatsService;
import com.wissen.panelytics.service.PeriodResolver;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/**
 * The Pending tab: which candidates have no final outcome yet, so a manager can see exactly
 * who's still "in flight" rather than having them silently folded into a ratio somewhere. Pairs
 * with the {@code includePending} flag on {@link StatsController#getStats} — this list is
 * unaffected by that flag (Pending candidates always show up here), the flag only controls
 * whether they count in the Hit Ratio. Sorted by days waiting, longest first.
 *
 * <p>Example: GET /api/pending?from=2026-09-01&to=2026-09-30
 */
@RestController
public class PendingController {

    private static final Logger log = LoggerFactory.getLogger(PendingController.class);

    private final StatsService statsService;

    public PendingController(StatsService statsService) {
        this.statsService = statsService;
    }

    @GetMapping("/api/pending")
    public List<PendingCandidateResponse> getPending(
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to,
            @RequestParam(defaultValue = "false") boolean r2Fallback,
            @RequestParam(defaultValue = "true") boolean finalStatusJoined
    ) {
        long started = System.nanoTime();
        LocalDate today = LocalDate.now();
        // No named period here: the Pending tab always sends explicit dates.
        PeriodResolver.Period range = PeriodResolver.resolve(from, to, null, today);
        List<PendingCandidateResponse> response = statsService
                .getPending(range.from(), range.to(), new FinalSelectSettings(r2Fallback, finalStatusJoined), today)
                .stream()
                .map(PendingCandidateResponse::from)
                .toList();
        log.debug("GET /api/pending {}..{} -> {} pending candidates in {} ms",
                range.from(), range.to(), response.size(), StatsController.elapsedMs(started));
        return response;
    }
}
