package com.wissen.panelytics.api;

import com.wissen.panelytics.api.dto.AggregatedRowResponse;
import com.wissen.panelytics.api.dto.InterviewDetailResponse;
import com.wissen.panelytics.domain.model.FinalSelectSettings;
import com.wissen.panelytics.domain.model.GroupDimension;
import com.wissen.panelytics.domain.model.Round;
import com.wissen.panelytics.service.PeriodResolver;
import com.wissen.panelytics.service.StatsService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.LocalDate;
import java.util.Comparator;
import java.util.List;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Serves the funnel table, Group By Director/Skill, and YTD/QTD/YTY views —
 * one endpoint, different query params, all backed by the single
 * StatsService.computeStats() call so every view stays consistent
 * (panelytics_production_architecture_plan.md §2, point 3).
 */
@RestController
public class StatsController {

    private final StatsService statsService;

    public StatsController(StatsService statsService) {
        this.statsService = statsService;
    }

    /**
     * Example: GET /api/stats?groupBy=DIRECTOR,SKILL&period=QTD&includePending=false
     * Example: GET /api/stats?from=2026-01-01&to=2026-01-31&groupBy=PANELIST,SKILL,ROUND
     */
    @GetMapping("/api/stats")
    public List<AggregatedRowResponse> getStats(
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to,
            @RequestParam(defaultValue = "PANELIST,SKILL,ROUND") String groupBy,
            @RequestParam(required = false) String period, // YTD | QTD | YTY — overrides from/to when set
            @RequestParam(defaultValue = "false") boolean includePending,
            @RequestParam(defaultValue = "true") boolean techEdSelect,
            @RequestParam(defaultValue = "true") boolean r2Fallback,
            @RequestParam(defaultValue = "true") boolean finalStatusJoined
    ) {
        LocalDate[] range = resolveRange(from, to, period);

        Set<GroupDimension> dimensions = Set.of(groupBy.split(",")).stream()
                .map(String::trim).map(String::toUpperCase).map(GroupDimension::valueOf)
                .collect(Collectors.toSet());

        FinalSelectSettings settings = new FinalSelectSettings(techEdSelect, r2Fallback, finalStatusJoined);

        // Alphabetical by name (derived from email — see PanelistIdentityResolver). Rows with no
        // name (PANELIST isn't part of this groupBy, e.g. Group By Skill/Round/Director) sort last
        // rather than dropping to the top on a null comparison.
        return statsService.computeStats(range[0], range[1], dimensions, settings, includePending)
                .rows().stream()
                .map(AggregatedRowResponse::from)
                .sorted(Comparator.comparing(AggregatedRowResponse::name, Comparator.nullsLast(String::compareToIgnoreCase)))
                .collect(Collectors.toList());
    }

    /**
     * Row-expansion drill-down (VERDICT_TABLE_SPEC.md §2): the individual interviews
     * behind one aggregated row. Pass the row's {@code email} (AggregatedRowResponse's
     * panelist identity, not {@code name}) and every value from its {@code interviewSets}
     * (repeatable — {@code interviewSet=Java&interviewSet=Python}, or comma-separated),
     * omitting any dimension not part of the current Group By, so the list reconciles
     * with it. Example: GET /api/stats/rows?panelist=priya.sharma@wissen.com&interviewSet=Java&round=R1
     */
    @GetMapping("/api/stats/rows")
    public List<InterviewDetailResponse> getRowDetails(
            @RequestParam(required = false) String from,
            @RequestParam(required = false) String to,
            @RequestParam(required = false) String period,
            @RequestParam(required = false) String panelist,
            @RequestParam(required = false) List<String> interviewSet,
            @RequestParam(required = false) String round,
            @RequestParam(defaultValue = "true") boolean techEdSelect,
            @RequestParam(defaultValue = "true") boolean r2Fallback,
            @RequestParam(defaultValue = "true") boolean finalStatusJoined
    ) {
        LocalDate[] range = resolveRange(from, to, period);
        Round roundEnum = round == null ? null : Round.valueOf(round.trim().toUpperCase());
        FinalSelectSettings settings = new FinalSelectSettings(techEdSelect, r2Fallback, finalStatusJoined);

        return statsService.getInterviewDetails(range[0], range[1], panelist, interviewSet, roundEnum, settings)
                .stream().map(InterviewDetailResponse::from).collect(Collectors.toList());
    }

    /** {from, to} — resolved from an explicit range or from a named period (YTD/QTD/YTY), shared by both endpoints. */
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
