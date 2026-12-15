package com.wissen.panelytics.api;

import com.wissen.panelytics.api.dto.RecruiterCandidateResponse;
import com.wissen.panelytics.api.dto.RecruiterRowResponse;
import com.wissen.panelytics.domain.model.FinalSelectSettings;
import com.wissen.panelytics.service.PeriodResolver;
import com.wissen.panelytics.service.RecruiterStatsService;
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
        LocalDate[] range = resolveRange(from, to, period);
        return recruiterStatsService.getRecruiterStats(range[0], range[1],
                        new FinalSelectSettings(r2Fallback, finalStatusJoined), includePending)
                .stream().map(RecruiterRowResponse::from).toList();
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
        LocalDate[] range = resolveRange(from, to, period);
        return recruiterStatsService.getRecruiterCandidates(range[0], range[1], recruiter,
                        new FinalSelectSettings(r2Fallback, finalStatusJoined))
                .stream().map(RecruiterCandidateResponse::from).toList();
    }

    /** {from, to} — the same resolution as StatsController (explicit range, or YTD/QTD/YTY). */
    private LocalDate[] resolveRange(String from, String to, String period) {
        LocalDate today = LocalDate.now();
        if (period != null) {
            PeriodResolver.Period resolved = switch (period.toUpperCase()) {
                case "YTD" -> PeriodResolver.yearToDate(today);
                case "QTD" -> PeriodResolver.quarterToDate(today);
                case "YTY" -> PeriodResolver.sameRangeLastYear(PeriodResolver.yearToDate(today));
                default -> throw new IllegalArgumentException("Unknown period: " + period + " (expected YTD, QTD, or YTY)");
            };
            return new LocalDate[]{resolved.from(), resolved.to()};
        }
        LocalDate fromDate = from != null ? LocalDate.parse(from) : LocalDate.of(2000, 1, 1);
        LocalDate toDate = to != null ? LocalDate.parse(to) : today;
        return new LocalDate[]{fromDate, toDate};
    }
}
