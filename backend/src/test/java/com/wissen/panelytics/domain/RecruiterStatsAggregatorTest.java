package com.wissen.panelytics.domain;

import com.wissen.panelytics.domain.model.FinalOutcome;
import com.wissen.panelytics.domain.model.FinalSelectSettings;
import com.wissen.panelytics.domain.model.InterviewRow;
import com.wissen.panelytics.domain.model.RecruiterCandidate;
import com.wissen.panelytics.domain.RecruiterStatsAggregator.FinalStatusGroup;
import com.wissen.panelytics.domain.model.RecruiterRow;
import com.wissen.panelytics.domain.model.Round;
import com.wissen.panelytics.domain.model.RowOutcome;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;

import static com.wissen.panelytics.domain.RecruiterStatsAggregator.classifyFinalStatus;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** Recruiter analysis — docs/PRD_RECRUITER_ANALYSIS.md §5–6. Recruiter and candidate names are made up. */
class RecruiterStatsAggregatorTest {

    private static final FinalSelectSettings DEFAULTS = FinalSelectSettings.defaults();
    private static final String A = "Recruiter A";
    private static final String B = "Recruiter B";

    /** The PRD §6.1 worked example. */
    private static List<InterviewRow> workedExample() {
        return List.of(
                r1("c1@x.com", "2026-01-01", RowOutcome.PASS, A),
                r2("c1@x.com", "2026-01-10", RowOutcome.PASS, A),
                techEd("c1@x.com", "2026-01-20", RowOutcome.PASS, ""),
                r1("c2@x.com", "2026-01-05", RowOutcome.PASS, A),
                r2("c2@x.com", "2026-01-15", RowOutcome.FAIL, B),
                r1("c3@x.com", "2026-02-02", RowOutcome.FAIL, A),
                r1("c4@x.com", "2026-03-01", RowOutcome.PASS, A),
                r1("c5@x.com", "2026-01-01", RowOutcome.FAIL, B),
                r1("c5@x.com", "2026-04-15", RowOutcome.PASS, A),
                r2("c5@x.com", "2026-04-20", RowOutcome.PASS, A));
    }

    @Test
    void workedExampleAllTime() {
        List<InterviewRow> all = workedExample();
        List<RecruiterRow> rows = aggregate(all, all, false);

        assertEquals(List.of(A, B), rows.stream().map(RecruiterRow::recruiter).toList());

        RecruiterRow a = rows.get(0);
        assertEquals(4, a.candidates());
        assertEquals(7, a.interviews());
        assertEquals(4, a.r1Interviews());
        assertEquals(2, a.r2Interviews());
        assertEquals(1, a.techEdInterviews());
        assertEquals(4, a.r1Candidates());
        assertEquals(3, a.r1Cleared());
        assertEquals(75.0, a.r1ClearRatePct(), 1e-9);
        assertEquals(2, a.r2Candidates());
        assertEquals(1, a.r2Cleared());
        assertEquals(50.0, a.r2ClearRatePct(), 1e-9);
        assertEquals(1, a.techEdCandidates());
        assertEquals(1, a.techEdSelected());
        assertEquals(100.0, a.techEdClearRatePct(), 1e-9);
        assertEquals(1, a.selected());
        assertEquals(2, a.rejected());
        assertEquals(1, a.pending());
        assertEquals(100.0 / 3, a.conversionRatePct(), 1e-9);
        assertEquals(7.0, a.interviewsPerHire(), 1e-9, "7 interviews for 1 selected");
        assertEquals(1, a.rejectedAtR1());
        assertEquals(1, a.rejectedAtR2());
        assertEquals(Round.R1, a.topDropOff(), "a tie between R1 and R2 goes to the earlier round");
        assertEquals(1, a.recruiterMismatches());
        assertFalse(a.finalStatusAvailable(), "no Final Status anywhere in the data");
        assertEquals(0, a.statusJoined());

        RecruiterRow b = rows.get(1);
        assertEquals(1, b.candidates(), "C5 belongs to B, the recruiter on its earliest R1");
        assertEquals(3, b.interviews());
        assertEquals(2, b.r1Interviews());
        assertEquals(1, b.r2Interviews());
        assertEquals(1, b.r1Candidates());
        assertEquals(0, b.r1Cleared(), "a fail anywhere in the round folds the round to a fail");
        assertEquals(0.0, b.r1ClearRatePct(), 1e-9);
        assertEquals(100.0, b.r2ClearRatePct(), 1e-9);
        assertNull(b.techEdClearRatePct());
        assertEquals(1, b.pending());
        assertNull(b.conversionRatePct(), "nothing resolved yet");
        assertNull(b.interviewsPerHire(), "nobody selected, so there is nothing to divide by");
        assertNull(b.topDropOff());
        assertEquals(2, b.recruiterMismatches());
    }

    @Test
    void workedExampleWithPendingIncluded() {
        List<InterviewRow> all = workedExample();
        List<RecruiterRow> rows = aggregate(all, all, true);

        assertEquals(25.0, rows.get(0).conversionRatePct(), 1e-9);
        assertEquals(0.0, rows.get(1).conversionRatePct(), 1e-9);
        assertEquals(7.0, rows.get(0).interviewsPerHire(), 1e-9, "the pending toggle does not move it");
        assertNull(rows.get(1).interviewsPerHire());
    }

    @Test
    void interviewsPerHireCountsEveryInterviewInTheBookOverSelected() {
        // Two candidates selected after three rounds each, one rejected at R1 after two attempts, and
        // one still in flight after R1: 3 + 3 + 2 + 1 = 9 interviews for 2 selected. The rejected and
        // pending candidates' interviews count, because they are panel time the book cost.
        List<InterviewRow> rows = List.of(
                r1("c1@x.com", "2026-01-01", RowOutcome.PASS, A),
                r2("c1@x.com", "2026-01-08", RowOutcome.PASS, A),
                techEd("c1@x.com", "2026-01-15", RowOutcome.PASS, ""),
                r1("c2@x.com", "2026-01-02", RowOutcome.PASS, A),
                r2("c2@x.com", "2026-01-09", RowOutcome.PASS, A),
                techEd("c2@x.com", "2026-01-16", RowOutcome.PASS, ""),
                r1("c3@x.com", "2026-01-03", RowOutcome.FAIL, A),
                r1("c3@x.com", "2026-01-20", RowOutcome.FAIL, A),
                r1("c4@x.com", "2026-01-04", RowOutcome.PASS, A));

        RecruiterRow a = aggregate(rows, rows, false).get(0);
        assertEquals(9, a.interviews());
        assertEquals(2, a.selected());
        assertEquals(1, a.rejected());
        assertEquals(1, a.pending());
        assertEquals(4.5, a.interviewsPerHire(), 1e-9);
        assertEquals(4.5, aggregate(rows, rows, true).get(0).interviewsPerHire(), 1e-9);
    }

    @Test
    void workedExampleFirstQuarter() {
        List<InterviewRow> all = workedExample();
        List<RecruiterRow> rows = aggregate(all, inPeriod(all, "2026-01-01", "2026-03-31"), false);

        assertEquals(List.of(A, B), rows.stream().map(RecruiterRow::recruiter).toList());
        RecruiterRow a = rows.get(0);
        assertEquals(4, a.candidates());
        assertEquals(7, a.interviews());
        assertEquals(1, a.selected());
        assertEquals(2, a.rejected());
        assertEquals(1, a.pending());

        RecruiterRow b = rows.get(1);
        assertEquals(1, b.candidates());
        assertEquals(1, b.interviews());
        assertEquals(1, b.rejected());
        assertEquals(0.0, b.conversionRatePct(), 1e-9);
        assertNull(b.interviewsPerHire(), "resolved, but nobody selected");
        assertEquals(7.0, a.interviewsPerHire(), 1e-9);
        assertEquals(Round.R1, b.topDropOff());
        assertEquals(0, b.recruiterMismatches());
    }

    @Test
    void workedExampleSecondQuarterKeepsTheRecruiterFromAnR1OutsideThePeriod() {
        List<InterviewRow> all = workedExample();
        List<RecruiterRow> rows = aggregate(all, inPeriod(all, "2026-04-01", "2026-06-30"), false);

        assertEquals(1, rows.size());
        RecruiterRow b = rows.get(0);
        assertEquals(B, b.recruiter());
        assertEquals(1, b.candidates());
        assertEquals(2, b.interviews());
        assertEquals(100.0, b.r1ClearRatePct(), 1e-9);
        assertEquals(100.0, b.r2ClearRatePct(), 1e-9);
        assertEquals(1, b.pending());
        assertEquals(2, b.recruiterMismatches());
    }

    @Test
    void candidateListForOneRecruiterMostRecentFirst() {
        List<InterviewRow> all = workedExample();
        List<RecruiterCandidate> list = RecruiterStatsAggregator.candidates(all,
                RecruiterStatsAggregator.attribute(all), DEFAULTS, RecruiterStatsAggregator.normalize(A));

        assertEquals(List.of("c4@x.com", "c3@x.com", "c1@x.com", "c2@x.com"),
                list.stream().map(RecruiterCandidate::candidate).toList());
        RecruiterCandidate c2 = list.get(3);
        assertTrue(c2.recruiterMismatch());
        assertEquals(RowOutcome.PASS, c2.r1Result());
        assertEquals(RowOutcome.FAIL, c2.r2Result());
        assertNull(c2.techEdResult());
        assertEquals(FinalOutcome.REJECTED, c2.finalOutcome());
        assertEquals(2, c2.interviews());
        assertEquals(LocalDate.parse("2026-01-05"), c2.firstInterviewDate());
        assertEquals(LocalDate.parse("2026-01-15"), c2.lastInterviewDate());
        assertFalse(list.get(0).recruiterMismatch());
        assertEquals(FinalOutcome.SELECTED, list.get(2).finalOutcome());
    }

    @Test
    void theEarliestR1DecidesEvenWhenALaterR1ComesFirstInTheSheet() {
        List<InterviewRow> all = List.of(
                r1("c@x.com", "2026-02-01", RowOutcome.PASS, B),
                r1("c@x.com", "2026-01-01", RowOutcome.PASS, A));

        assertEquals(List.of(A), names(aggregate(all, all, false)));
    }

    @Test
    void blankSchedulerFallsBackToTheNextR1ThenToR2ThenToUnassigned() {
        List<InterviewRow> all = List.of(
                r1("next-r1@x.com", "2026-01-01", RowOutcome.PASS, null),
                r1("next-r1@x.com", "2026-01-02", RowOutcome.PASS, A),
                r2("only-r2@x.com", "2026-01-03", RowOutcome.PASS, B),
                r1("nobody@x.com", "2026-01-04", RowOutcome.PASS, null));

        RecruiterStatsAggregator.Attribution attribution = RecruiterStatsAggregator.attribute(all);
        assertEquals(A, attribution.displayName(attribution.keyOf("next-r1@x.com")));
        assertEquals(B, attribution.displayName(attribution.keyOf("only-r2@x.com")));
        assertNull(attribution.keyOf("nobody@x.com"));
        assertEquals(List.of(A, B, RecruiterStatsAggregator.UNASSIGNED), names(aggregate(all, all, false)));
    }

    @Test
    void aTechEdOnlyCandidateIsUnassignedAndUnassignedIsAlwaysLast() {
        List<InterviewRow> all = List.of(
                techEd("t1@x.com", "2026-01-01", RowOutcome.PASS, ""),
                techEd("t2@x.com", "2026-01-01", RowOutcome.FAIL, ""),
                r1("c@x.com", "2026-01-01", RowOutcome.PASS, A));

        List<RecruiterRow> rows = aggregate(all, all, false);
        assertEquals(List.of(A, RecruiterStatsAggregator.UNASSIGNED), names(rows));
        RecruiterRow unassigned = rows.get(1);
        assertTrue(unassigned.unassigned());
        assertEquals(2, unassigned.candidates());
        assertEquals(1, unassigned.selected());
        assertEquals(1, unassigned.rejected());
        assertEquals(Round.TECHED, unassigned.topDropOff());
        assertEquals(0, unassigned.recruiterMismatches());

        List<RecruiterCandidate> list = RecruiterStatsAggregator.candidates(all,
                RecruiterStatsAggregator.attribute(all), DEFAULTS, null);
        assertEquals(2, list.size());
    }

    @Test
    void recruiterNamesGroupIgnoringCaseAndSpacingAndKeepTheFirstSpelling() {
        List<InterviewRow> all = List.of(
                r1("c1@x.com", "2026-01-01", RowOutcome.PASS, "Recruiter  A"),
                r1("c2@x.com", "2026-01-02", RowOutcome.PASS, "recruiter a"),
                r2("c1@x.com", "2026-01-03", RowOutcome.PASS, "RECRUITER A"));

        List<RecruiterRow> rows = aggregate(all, all, false);
        assertEquals(List.of("Recruiter A"), names(rows));
        assertEquals(2, rows.get(0).candidates());
        assertEquals(0, rows.get(0).recruiterMismatches());
    }

    /**
     * Every Final Status wording the two workbooks use funnels into five groups — the real
     * export's vocabulary and the sample's, in one list (product decision, 15 Dec 2026).
     */
    @Test
    void everyFinalStatusWordingFunnelsIntoFiveGroups() {
        assertEquals(FinalStatusGroup.JOINED, classifyFinalStatus("Joined"));

        assertEquals(FinalStatusGroup.DROPPED_AFTER_SELECT, classifyFinalStatus("Select Drop"));
        assertEquals(FinalStatusGroup.DROPPED_AFTER_SELECT, classifyFinalStatus("No Show"));
        assertEquals(FinalStatusGroup.DROPPED_AFTER_SELECT, classifyFinalStatus("Offer Declined"));

        assertEquals(FinalStatusGroup.DOCUMENT_MISMATCH, classifyFinalStatus("Documents Not Matched"));

        assertEquals(FinalStatusGroup.REJECTED, classifyFinalStatus("Teched Reject"));
        assertEquals(FinalStatusGroup.REJECTED, classifyFinalStatus("TechEd Reject"), "casing varies in the real export");
        assertEquals(FinalStatusGroup.REJECTED, classifyFinalStatus("CR1 Reject"));

        assertEquals(FinalStatusGroup.IN_PROGRESS, classifyFinalStatus("Offer Extended"));
        assertEquals(FinalStatusGroup.IN_PROGRESS, classifyFinalStatus("Client Feedback Awaited"));
        assertEquals(FinalStatusGroup.IN_PROGRESS, classifyFinalStatus("Position went on Hold"));
        assertEquals(FinalStatusGroup.IN_PROGRESS, classifyFinalStatus("Some wording nobody has used yet"),
                "an unknown wording is never dropped silently");

        assertEquals(FinalStatusGroup.NONE, classifyFinalStatus(""));
        assertEquals(FinalStatusGroup.NONE, classifyFinalStatus(null));
    }

    @Test
    void theFiveStatusGroupsAreCountedPerRecruiter() {
        List<InterviewRow> all = List.of(
                r1("c1@x.com", "2026-01-01", RowOutcome.PASS, A),
                techEd("c1@x.com", "2026-01-10", RowOutcome.PASS, "Joined"),
                r1("c2@x.com", "2026-01-01", RowOutcome.PASS, A),
                techEd("c2@x.com", "2026-01-10", RowOutcome.PASS, "Select Drop"),
                r1("c3@x.com", "2026-01-01", RowOutcome.PASS, A),
                techEd("c3@x.com", "2026-01-10", RowOutcome.PASS, "Offer Extended"),
                r1("c4@x.com", "2026-01-01", RowOutcome.PASS, A),
                techEd("c4@x.com", "2026-01-10", RowOutcome.FAIL, "Teched Reject"),
                r1("c5@x.com", "2026-01-01", RowOutcome.PASS, A),
                techEd("c5@x.com", "2026-01-10", RowOutcome.PASS, "Documents Not Matched"));

        RecruiterRow a = aggregate(all, all, false).get(0);
        assertTrue(a.finalStatusAvailable());
        assertEquals(1, a.statusJoined());
        assertEquals(1, a.statusDroppedAfterSelect());
        assertEquals(1, a.statusDocumentMismatch());
        assertEquals(1, a.statusRejected());
        assertEquals(1, a.statusInProgress());
        assertEquals(4, a.selected(), "the TechEd decision still decides the outcome, not the status");
        assertEquals(1, a.rejected());
    }

    @Test
    void withNoFinalStatusAnywhereTheGroupsAreZeroAndFlaggedUnavailable() {
        List<InterviewRow> all = List.of(
                r1("c1@x.com", "2026-01-01", RowOutcome.PASS, A),
                techEd("c1@x.com", "2026-01-10", RowOutcome.PASS, ""));

        RecruiterRow a = aggregate(all, all, false).get(0);
        assertFalse(a.finalStatusAvailable());
        assertEquals(0, a.statusJoined());
        assertEquals(1, a.selected());
    }

    /**
     * "Not Scheduled" is the real export's way of saying no recruiter scheduled this interview.
     * It must not become a recruiter row, and the candidate keeps the recruiter from their other
     * rows (product decision, 15 Dec 2026).
     */
    @Test
    void notScheduledIsNotARecruiterAndTheCandidateKeepsTheirOwn() {
        List<InterviewRow> all = List.of(
                r1("c1@x.com", "2026-01-01", RowOutcome.PASS, "Not Scheduled"),
                r1("c1@x.com", "2026-01-02", RowOutcome.PASS, A),
                r2("c1@x.com", "2026-01-20", RowOutcome.PASS, "Not Scheduled"),
                r1("c2@x.com", "2026-01-03", RowOutcome.FAIL, "not scheduled"),
                r2("c3@x.com", "2026-01-04", RowOutcome.PASS, "  Not   Scheduled  "));

        List<RecruiterRow> rows = aggregate(all, all, false);
        assertEquals(List.of(A, RecruiterStatsAggregator.UNASSIGNED), names(rows));

        RecruiterRow a = rows.get(0);
        assertEquals(1, a.candidates(), "c1 is A's, from the first R1 row that names a real recruiter");
        assertEquals(3, a.interviews(), "including the two Not Scheduled rows");
        assertEquals(0, a.recruiterMismatches(), "Not Scheduled is absence, not a different recruiter");

        RecruiterRow unassigned = rows.get(1);
        assertEquals(2, unassigned.candidates(), "c2 and c3 name no recruiter anywhere");
    }

    @Test
    void finalSelectSettingsAreHonoured() {
        List<InterviewRow> all = List.of(
                r1("c1@x.com", "2026-01-01", RowOutcome.PASS, A),
                r2("c1@x.com", "2026-01-02", RowOutcome.PASS, A),
                r1("c2@x.com", "2026-01-01", RowOutcome.PASS, A),
                techEd("c2@x.com", "2026-01-10", RowOutcome.FAIL, "Joined"));
        RecruiterStatsAggregator.Attribution attribution = RecruiterStatsAggregator.attribute(all);

        RecruiterRow defaults = RecruiterStatsAggregator.aggregate(all, attribution, DEFAULTS, false, true).get(0);
        assertEquals(1, defaults.pending(), "R2 pass, no TechEd: Pending with the R2 fallback off");
        assertEquals(1, defaults.selected(), "Final Status Joined beats the TechEd reject");

        RecruiterRow fallbackNoJoined = RecruiterStatsAggregator.aggregate(all, attribution,
                new FinalSelectSettings(true, false), false, true).get(0);
        assertEquals(1, fallbackNoJoined.selected(), "R2 fallback on: the R2 pass is final");
        assertEquals(1, fallbackNoJoined.rejected(), "Joined rule off: the TechEd reject stands");
        assertEquals(Round.TECHED, fallbackNoJoined.topDropOff());
    }

    @Test
    void anEmptyDatasetHasNoRows() {
        assertTrue(aggregate(List.of(), List.of(), false).isEmpty());
        assertTrue(RecruiterStatsAggregator.candidates(List.of(), RecruiterStatsAggregator.attribute(List.of()),
                DEFAULTS, null).isEmpty());
    }

    private static List<RecruiterRow> aggregate(List<InterviewRow> all, List<InterviewRow> period, boolean includePending) {
        return RecruiterStatsAggregator.aggregate(period, RecruiterStatsAggregator.attribute(all), DEFAULTS,
                includePending, RecruiterStatsAggregator.finalStatusAvailable(all));
    }

    private static List<InterviewRow> inPeriod(List<InterviewRow> rows, String from, String to) {
        LocalDate f = LocalDate.parse(from);
        LocalDate t = LocalDate.parse(to);
        return rows.stream().filter(r -> !r.interviewDate().isBefore(f) && !r.interviewDate().isAfter(t)).toList();
    }

    private static List<String> names(List<RecruiterRow> rows) {
        return rows.stream().map(RecruiterRow::recruiter).toList();
    }

    private static InterviewRow r1(String candidate, String date, RowOutcome outcome, String scheduledBy) {
        return row(candidate, Round.R1, date, outcome, scheduledBy);
    }

    private static InterviewRow r2(String candidate, String date, RowOutcome outcome, String scheduledBy) {
        return row(candidate, Round.R2, date, outcome, scheduledBy);
    }

    private static InterviewRow row(String candidate, Round round, String date, RowOutcome outcome, String scheduledBy) {
        return new InterviewRow("Panelist P", candidate, "", "Java", round, outcome, LocalDate.parse(date),
                round + " Java", "", false, outcome == RowOutcome.PASS ? "HIRE" : "REJECT", scheduledBy);
    }

    private static InterviewRow techEd(String candidate, String date, RowOutcome outcome, String finalStatus) {
        return new InterviewRow("Panelist T", candidate, "", "Java", Round.TECHED, outcome, LocalDate.parse(date),
                "TechEd", finalStatus, false, outcome == RowOutcome.PASS ? "SELECTED" : "REJECTED");
    }
}
