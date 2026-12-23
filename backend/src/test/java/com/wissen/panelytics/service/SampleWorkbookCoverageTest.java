package com.wissen.panelytics.service;

import com.wissen.panelytics.domain.RecruiterStatsAggregator;
import com.wissen.panelytics.domain.model.FinalOutcome;
import com.wissen.panelytics.domain.model.FinalSelectSettings;
import com.wissen.panelytics.domain.model.GroupDimension;
import com.wissen.panelytics.domain.model.InterviewRow;
import com.wissen.panelytics.domain.model.RecruiterRow;
import com.wissen.panelytics.domain.model.Round;
import com.wissen.panelytics.domain.model.RowOutcome;
import com.wissen.panelytics.ingestion.ExcelUploadAdapter;
import com.wissen.panelytics.persistence.repository.InterviewRepository;
import com.wissen.panelytics.persistence.repository.PanelistRepository;
import org.junit.jupiter.api.Test;

import java.io.InputStream;
import java.time.LocalDate;
import java.util.EnumSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Predicate;
import java.util.stream.Collectors;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

/**
 * The bundled sample workbook is what every new developer, demo and screenshot runs on, so it has
 * to exercise the product's features rather than just parse. This pins that: each check below is
 * a behaviour the sample must still demonstrate.
 *
 * <p>It is a coverage check, not a numbers check — it never asserts a specific figure, so
 * regenerating the sample with different dummy data keeps it passing as long as the feature is
 * still represented. {@link PanelStatsRegressionTest} is the one that pins exact numbers.
 */
class SampleWorkbookCoverageTest {

    private static final LocalDate FROM = LocalDate.of(2000, 1, 1);
    private static final LocalDate TO = LocalDate.of(2030, 12, 31);
    private static final FinalSelectSettings SETTINGS = FinalSelectSettings.defaults();

    private static List<InterviewRow> sampleRows() throws Exception {
        try (InputStream in = SampleWorkbookCoverageTest.class.getResourceAsStream("/sample/sample_panel_stats.xlsx")) {
            return new ExcelUploadAdapter(in, "R1_R2", "TechEd").fetch();
        }
    }

    private static StatsService statsService(List<InterviewRow> rows) {
        ExcelUploadStore store = new ExcelUploadStore();
        store.replace("sample_panel_stats.xlsx", rows);
        return new StatsService(mock(InterviewRepository.class), mock(PanelistRepository.class), store);
    }

    @Test
    void ingestionShapesAreAllPresent() throws Exception {
        List<InterviewRow> rows = sampleRows();

        assertTrue(rows.size() > 200, "enough rows for believable per-panel sample sizes");
        for (Round round : Round.values()) {
            assertTrue(rows.stream().anyMatch(r -> r.round() == round), round + " rows");
        }
        for (RowOutcome outcome : RowOutcome.values()) {
            assertTrue(rows.stream().anyMatch(r -> r.outcome() == outcome), outcome + " rows");
        }
        // The finer labels behind pass/fail, kept for the round breakdown.
        Set<String> labels = rows.stream().map(InterviewRow::resultLabel).collect(Collectors.toSet());
        assertTrue(labels.containsAll(Set.of("HIRE", "MUST_HIRE", "REJECT", "KNOWLEDGE_GAP")),
                "all four R1/R2 result labels, got " + labels);

        assertTrue(rows.stream().anyMatch(r -> r.techEdUnassigned()),
                "a TechEd row whose Teched column was blank -> Unassigned TechEd panelist");
        assertTrue(rows.stream().anyMatch(r -> r.finalStatusRaw() != null && !r.finalStatusRaw().isBlank()),
                "TechEd rows carrying a Final Status");
        assertTrue(rows.stream().anyMatch(r -> RecruiterStatsAggregator.normalize(r.scheduledBy()) != null),
                "R1/R2 rows naming a recruiter");
        // The adapter keeps "Not Scheduled" verbatim; only recruiter analysis reads it as absence.
        assertTrue(rows.stream().anyMatch(r -> "Not Scheduled".equalsIgnoreCase(String.valueOf(r.scheduledBy()))),
                "R1/R2 rows carrying the export's \"Not Scheduled\" placeholder");
        assertTrue(rows.stream().anyMatch(r -> r.skill() != null && !r.skill().isBlank()), "skills extracted");
    }

    /** Every round-marker spelling the detector understands should appear, not just "R1 X". */
    @Test
    void roundNameSpellingVariantsArePresent() throws Exception {
        Set<String> setNames = sampleRows().stream()
                .map(InterviewRow::rawInterviewSetName)
                .map(s -> s.toLowerCase(java.util.Locale.ROOT))
                .collect(Collectors.toSet());

        for (String marker : List.of("r1 ", "r-1 ", "round 1", "1st round", "first round",
                                     "r2 ", "r-2 ", "round 2", "2nd round", "second round")) {
            assertTrue(setNames.stream().anyMatch(s -> s.contains(marker)),
                    "no Interview Set Name contains " + marker);
        }
    }

    @Test
    void everyFinalOutcomeAndBothPendingReasonsOccur() throws Exception {
        StatsService service = statsService(sampleRows());
        var stats = service.computeStats(FROM, TO, EnumSet.of(GroupDimension.PANELIST), SETTINGS, false);

        Set<FinalOutcome> outcomes = stats.decisions().values().stream()
                .map(d -> d.outcome()).collect(Collectors.toSet());
        assertTrue(outcomes.containsAll(Set.of(FinalOutcome.SELECTED, FinalOutcome.REJECTED, FinalOutcome.PENDING)),
                "all three final outcomes, got " + outcomes);

        Set<String> bases = stats.decisions().values().stream().map(d -> d.basis()).collect(Collectors.toSet());
        assertTrue(bases.stream().anyMatch(b -> b.startsWith("R1 Select")), "a candidate awaiting R2");
        assertTrue(bases.stream().anyMatch(b -> b.startsWith("R2 Select")), "a candidate awaiting TechEd");
        assertTrue(bases.contains("Final Status: Joined"), "a candidate selected by the Joined rule");
        assertTrue(bases.contains("TechEd Select"), "a candidate selected at TechEd");
        assertTrue(bases.contains("TechEd Reject"), "a candidate rejected at TechEd");
        assertTrue(bases.contains("R1 Reject") && bases.contains("R2 Reject"), "rejections at R1 and R2");

        assertTrue(stats.profiles().values().stream().anyMatch(p -> p.techEdConflict),
                "a candidate with two conflicting TechEd decisions");
        assertFalse(service.getPending(FROM, TO, SETTINGS, LocalDate.now()).isEmpty(), "the Pending tab has rows");
    }

    /**
     * The Panel Score is the headline per-row signal, so every score status it can show must be
     * reachable, and the scores themselves must span the range rather than bunching up.
     */
    @Test
    void everyScoreStatusAndASpreadOfScoresAndDeviationsOccur() throws Exception {
        var stats = statsService(sampleRows())
                .computeStats(FROM, TO, EnumSet.of(GroupDimension.PANELIST), SETTINGS, false);
        var rows = stats.rows().stream()
                .map(r -> com.wissen.panelytics.api.dto.AggregatedRowResponse.from(r, stats.benchmark()))
                .toList();

        Set<String> statuses = rows.stream()
                .map(r -> r.verdict() == null ? "NONE" : r.verdict().status())
                .collect(Collectors.toSet());
        assertTrue(statuses.containsAll(Set.of("SCORED", "LOW_SAMPLE", "INSUFFICIENT_DATA")),
                "every score status should be demonstrable, got " + statuses);

        // There is no Good/OK/Bad label any more, so the spread is asserted on the numbers: the
        // sample must still show a weak, a middling and a strong panel.
        List<Integer> scores = rows.stream()
                .map(r -> r.verdict() == null ? null : r.verdict().score())
                .filter(java.util.Objects::nonNull)
                .toList();
        assertTrue(scores.stream().anyMatch(sc -> sc < 50), "a panel scoring under 50, got " + scores);
        assertTrue(scores.stream().anyMatch(sc -> sc >= 50 && sc < 75), "a panel scoring 50-74, got " + scores);
        assertTrue(scores.stream().anyMatch(sc -> sc >= 75), "a panel scoring 75 or more, got " + scores);

        Predicate<Double> big = d -> d != null && Math.abs(d) >= 20;
        assertTrue(rows.stream().anyMatch(r -> big.test(r.deviationPp()) && r.deviationPp() < 0),
                "a panel rejecting far more than its peers");
        assertTrue(rows.stream().anyMatch(r -> big.test(r.deviationPp()) && r.deviationPp() > 0),
                "a panel passing far more than its peers");
        assertTrue(rows.stream().anyMatch(r -> r.skills().size() > 1), "a panelist covering several skills");
        assertTrue(rows.stream().anyMatch(r -> r.rounds().size() > 1), "a panelist taking several rounds");
        // A PRMedian per round means the benchmark is meaningful in each.
        for (Round round : Round.values()) {
            assertTrue(stats.benchmark().median(round) != null, "no PRMedian for " + round);
        }
    }

    @Test
    void everyGroupByViewReturnsRows() throws Exception {
        StatsService service = statsService(sampleRows());
        for (Set<GroupDimension> groupBy : List.of(
                EnumSet.of(GroupDimension.PANELIST),
                EnumSet.of(GroupDimension.SKILL),
                EnumSet.of(GroupDimension.ROUND),
                EnumSet.of(GroupDimension.DIRECTOR),
                EnumSet.of(GroupDimension.ROUND, GroupDimension.SKILL))) {
            assertFalse(service.computeStats(FROM, TO, groupBy, SETTINGS, false).rows().isEmpty(),
                    "no rows for Group By " + groupBy);
        }
        assertTrue(service.computeStats(FROM, TO, EnumSet.of(GroupDimension.SKILL), SETTINGS, false)
                .rows().stream().anyMatch(r -> r.panelCount() > 1),
                "a skill covered by more than one panel, for Interviews per Panel");
    }

    @Test
    void recruiterAnalysisIsFullyExercised() throws Exception {
        List<InterviewRow> rows = sampleRows();
        List<RecruiterRow> recruiters = RecruiterStatsAggregator.aggregate(rows,
                RecruiterStatsAggregator.attribute(rows), SETTINGS, false,
                RecruiterStatsAggregator.finalStatusAvailable(rows));

        assertTrue(recruiters.size() >= 4, "several recruiters to compare");
        assertTrue(recruiters.stream().anyMatch(RecruiterRow::unassigned),
                "an Unassigned row, from candidates no row names a recruiter for");
        assertTrue(recruiters.stream().filter(r -> !r.unassigned()).allMatch(r -> r.candidates() > 0));

        assertTrue(recruiters.stream().anyMatch(r -> r.selected() > 0), "selections");
        assertTrue(recruiters.stream().anyMatch(r -> r.pending() > 0), "candidates still in flight");
        assertTrue(recruiters.stream().anyMatch(r -> r.conversionRatePct() != null), "a computable conversion rate");
        assertTrue(recruiters.stream().anyMatch(r -> !r.unassigned() && r.conversionRatePct() == null),
                "a recruiter whose book is all still in flight, so Conversion Rate renders as a dash");
        assertTrue(recruiters.stream().anyMatch(r -> !r.unassigned() && r.techEdClearRatePct() == null),
                "a recruiter nobody from whose book reached TechEd, so TechEd Clear renders as a dash");
        assertTrue(recruiters.stream().anyMatch(r -> !r.unassigned() && r.interviewsPerHire() == null),
                "a recruiter with nobody selected, so Interviews per Hire renders as a dash");
        assertTrue(recruiters.stream().map(RecruiterRow::interviewsPerHire).filter(java.util.Objects::nonNull)
                        .distinct().count() > 1,
                "Interviews per Hire should differ between recruiters, or the column compares nothing");

        Set<Round> dropOffs = recruiters.stream().map(RecruiterRow::topDropOff)
                .filter(java.util.Objects::nonNull).collect(Collectors.toSet());
        assertTrue(dropOffs.size() > 1, "recruiters should not all drop off at the same round, got " + dropOffs);

        // Every Final Status wording in the sheet funnels into these five; all five should occur.
        assertTrue(recruiters.stream().anyMatch(RecruiterRow::finalStatusAvailable), "Final Status present");
        assertTrue(recruiters.stream().mapToInt(RecruiterRow::statusJoined).sum() > 0, "Joined");
        assertTrue(recruiters.stream().mapToInt(RecruiterRow::statusDroppedAfterSelect).sum() > 0,
                "Dropped after select (Select Drop / No Show / Offer Declined)");
        assertTrue(recruiters.stream().mapToInt(RecruiterRow::statusDocumentMismatch).sum() > 0,
                "Document mismatch");
        assertTrue(recruiters.stream().mapToInt(RecruiterRow::statusRejected).sum() > 0, "Rejected");
        assertTrue(recruiters.stream().mapToInt(RecruiterRow::statusInProgress).sum() > 0, "In progress");

        assertFalse(RecruiterStatsAggregator.candidates(rows,
                RecruiterStatsAggregator.attribute(rows), SETTINGS,
                RecruiterStatsAggregator.normalize(
                        recruiters.stream().filter(r -> !r.unassigned()).findFirst().orElseThrow().recruiter()))
                .isEmpty(), "the row expansion lists candidates");
    }

    /**
     * A handful of candidates have their rounds scheduled by different people (16 Dec 2026: the
     * sample now covers this, where it used to be deliberately absent). The candidate still belongs
     * to their R1 recruiter; the extra names only show up as the mismatch count in the row
     * expansion. It stays a minority, as it is in the real export.
     */
    @Test
    void someCandidatesHaveRoundsScheduledByDifferentRecruiters() throws Exception {
        List<InterviewRow> rows = sampleRows();
        Map<String, Set<String>> byCandidate = rows.stream()
                .filter(r -> RecruiterStatsAggregator.normalize(r.scheduledBy()) != null)
                .collect(Collectors.groupingBy(InterviewRow::candidate,
                        Collectors.mapping(r -> RecruiterStatsAggregator.normalize(r.scheduledBy()),
                                Collectors.toSet())));
        long mixed = byCandidate.values().stream().filter(v -> v.size() > 1).count();
        assertTrue(mixed > 0, "no candidate demonstrates the recruiter-mismatch flag");
        assertTrue(mixed < byCandidate.size() / 10,
                "mismatches should stay a minority, got " + mixed + " of " + byCandidate.size());

        List<RecruiterRow> recruiters = RecruiterStatsAggregator.aggregate(rows,
                RecruiterStatsAggregator.attribute(rows), SETTINGS, false,
                RecruiterStatsAggregator.finalStatusAvailable(rows));
        assertTrue(recruiters.stream().mapToInt(RecruiterRow::recruiterMismatches).sum() > 0,
                "the mismatch count never reaches a recruiter row");
    }

    /** Dates must reach the present, or Last 30 Days and the current month look broken in a demo. */
    @Test
    void datesRunUpToTheRecentPastSoEveryTimePeriodHasData() throws Exception {
        List<InterviewRow> rows = sampleRows();
        LocalDate latest = rows.stream().map(InterviewRow::interviewDate)
                .filter(java.util.Objects::nonNull).max(LocalDate::compareTo).orElseThrow();
        LocalDate earliest = rows.stream().map(InterviewRow::interviewDate)
                .filter(java.util.Objects::nonNull).min(LocalDate::compareTo).orElseThrow();

        assertTrue(earliest.isBefore(latest.minusMonths(3)), "a range wide enough for Quarter and Custom");
        // Deliberately generous: the file is static, so it ages. It only has to stay recent enough
        // that a reviewer sees data in the wider periods without hand-editing dates.
        assertTrue(latest.isAfter(LocalDate.of(2026, 12, 1)),
                "sample data ends " + latest + "; regenerate it so recent periods are not empty");
    }
}
