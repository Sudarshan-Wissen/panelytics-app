package com.wissen.panelytics.service;

import java.time.LocalDate;
import java.time.YearMonth;
import java.time.temporal.IsoFields;

/**
 * Resolves the YTD / QTD / YTY period boundaries called for in
 * docs/archive/PRODUCTION_ARCHITECTURE_PLAN.md §5 and §9. Calendar-based for
 * v1 — the plan explicitly flags fiscal-vs-calendar quarter/year as a
 * two-minute conversation to have before this matters; swap the quarter
 * math here if Wissen's fiscal year doesn't start in January.
 */
public final class PeriodResolver {

    /** Lower bound used when a request gives no {@code from}: earlier than any interview data. */
    public static final LocalDate EARLIEST = LocalDate.of(2000, 1, 1);

    private PeriodResolver() {
    }

    public record Period(LocalDate from, LocalDate to) {
    }

    public static Period yearToDate(LocalDate asOf) {
        return new Period(LocalDate.of(asOf.getYear(), 1, 1), asOf);
    }

    public static Period quarterToDate(LocalDate asOf) {
        int quarter = asOf.get(IsoFields.QUARTER_OF_YEAR);
        int startMonth = (quarter - 1) * 3 + 1;
        return new Period(LocalDate.of(asOf.getYear(), startMonth, 1), asOf);
    }

    /** Same calendar range, one year earlier — for the year-on-year comparison view. */
    public static Period sameRangeLastYear(Period current) {
        return new Period(current.from().minusYears(1), current.to().minusYears(1));
    }

    /**
     * Plug-in point for the scheduled monthly panel report (Phase 3): the report job resolves
     * "last month" through this. Nothing calls it until that job exists.
     */
    public static Period fullMonth(YearMonth month) {
        return new Period(month.atDay(1), month.atEndOfMonth());
    }

    /**
     * The {from, to} range for an API request: a named period (YTD, QTD or YTY) when given,
     * which overrides from/to; otherwise the explicit ISO dates, defaulting to
     * {@link #EARLIEST} and {@code today}. Shared by StatsController and RecruiterController so
     * the two tabs always read the same dates. An unknown period, or a date that does not parse,
     * throws, which ApiExceptionHandler turns into a 400.
     */
    public static Period resolve(String from, String to, String period, LocalDate today) {
        if (period != null) {
            return switch (period.toUpperCase()) {
                case "YTD" -> yearToDate(today);
                case "QTD" -> quarterToDate(today);
                case "YTY" -> sameRangeLastYear(yearToDate(today));
                default -> throw new IllegalArgumentException("Unknown period: " + period + " (expected YTD, QTD, or YTY)");
            };
        }
        LocalDate fromDate = from != null ? LocalDate.parse(from) : EARLIEST;
        LocalDate toDate = to != null ? LocalDate.parse(to) : today;
        return new Period(fromDate, toDate);
    }
}
