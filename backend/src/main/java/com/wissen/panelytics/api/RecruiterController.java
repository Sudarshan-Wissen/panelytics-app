package com.wissen.panelytics.api;

import com.wissen.panelytics.api.dto.RecruiterCandidateResponse;
import com.wissen.panelytics.api.dto.RecruiterRowResponse;
import com.wissen.panelytics.domain.model.FinalSelectSettings;
import com.wissen.panelytics.service.PeriodResolver;
import com.wissen.panelytics.service.RecruiterStatsService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.List;

/**
 * The Recruiters tab (docs/PRD_RECRUITER_ANALYSIS.md): one row per recruiter, and the candidates
 * behind a row. Same period and final-select parameters, with the same defaults, as
 * {@link StatsController}; panel endpoints are untouched by this controller.
 *
 * <p>Example: GET /api/recruiters/stats?from=2026-01-01&to=2026-03-31&includePending=false
 * <br>Example: GET /api/recruiters/candidates?recruiter=Recruiter%20A&from=2026-01-01&to=2026-03-31
 */
@RestController
public class RecruiterController {

    private static final Logger log = LoggerFactory.getLogger(RecruiterController.class);

    private final RecruiterStatsService recruiterStatsService;

    public RecruiterController(RecruiterStatsService recruiterStatsService) {
        this.recruiterStatsService = recruiterStatsService;
    }

    @GetMapping("/api/recruiters/stats")
    public List<RecruiterRowResponse> getRecruiterStats(
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to,
            @RequestParam(required = false) String period, // YTD | QTD | YTY — overrides from/to when set
            @RequestParam(defaultValue = "false") boolean includePending,
            @RequestParam(defaultValue = "false") boolean r2Fallback,
            @RequestParam(defaultValue = "true") boolean finalStatusJoined
    ) {
        long started = System.nanoTime();
        PeriodResolver.Period range = PeriodResolver.resolve(from, to, period, LocalDate.now());
        List<RecruiterRowResponse> response = recruiterStatsService.getRecruiterStats(range.from(), range.to(),
                        new FinalSelectSettings(r2Fallback, finalStatusJoined), includePending)
                .stream().map(RecruiterRowResponse::from).toList();
        log.debug("GET /api/recruiters/stats {}..{} includePending={} -> {} recruiters in {} ms",
                range.from(), range.to(), includePending, response.size(), StatsController.elapsedMs(started));
        return response;
    }

    /**
     * The candidates behind one recruiter row. {@code recruiter} is the row's {@code recruiter}
     * value (matched case-insensitively), or "Unassigned".
     */
    @GetMapping("/api/recruiters/candidates")
    public List<RecruiterCandidateResponse> getRecruiterCandidates(
            @RequestParam(required = false) String recruiter,
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to,
            @RequestParam(required = false) String period,
            @RequestParam(defaultValue = "false") boolean r2Fallback,
            @RequestParam(defaultValue = "true") boolean finalStatusJoined
    ) {
        if (recruiter == null || recruiter.isBlank()) {
            throw new IllegalArgumentException("recruiter is required");
        }
        long started = System.nanoTime();
        PeriodResolver.Period range = PeriodResolver.resolve(from, to, period, LocalDate.now());
        List<RecruiterCandidateResponse> response = recruiterStatsService.getRecruiterCandidates(range.from(), range.to(),
                        recruiter, new FinalSelectSettings(r2Fallback, finalStatusJoined))
                .stream().map(RecruiterCandidateResponse::from).toList();
        // Recruiter names are people's names, so the log carries the count only.
        log.debug("GET /api/recruiters/candidates {}..{} -> {} candidates in {} ms",
                range.from(), range.to(), response.size(), StatsController.elapsedMs(started));
        return response;
    }

}
