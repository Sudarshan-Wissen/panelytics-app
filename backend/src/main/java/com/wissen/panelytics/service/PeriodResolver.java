package com.wissen.panelytics.service;

import java.time.LocalDate;
import java.time.YearMonth;
import java.time.temporal.IsoFields;

/**
 * Resolves the YTD / QTD / YTY period boundaries called for in
 * panelytics_production_architecture_plan.md §5 and §9. Calendar-based for
 * v1 — the plan explicitly flags fiscal-vs-calendar quarter/year as a
 * two-minute conversation to have before this matters; swap the quarter
 * math here if Wissen's fiscal year doesn't start in January.
 */
public final class PeriodResolver {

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

    public static Period fullMonth(YearMonth month) {
        return new Period(month.atDay(1), month.atEndOfMonth());
    }
}
