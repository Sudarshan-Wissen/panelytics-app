package com.wissen.panelytics.service;

import com.wissen.panelytics.domain.model.FinalOutcome;
import com.wissen.panelytics.domain.model.FinalSelectSettings;
import com.wissen.panelytics.domain.model.GroupDimension;
import com.wissen.panelytics.domain.model.InterviewRow;
import com.wissen.panelytics.domain.model.RecruiterCandidate;
import com.wissen.panelytics.domain.model.RecruiterRow;
import com.wissen.panelytics.domain.model.Round;
import com.wissen.panelytics.domain.model.RowOutcome;
import com.wissen.panelytics.persistence.repository.InterviewRepository;
import com.wissen.panelytics.persistence.repository.PanelistRepository;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.EnumSet;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;

/** The recruiter view reads the same rows and period as panel stats, but attributes over all data. */
class RecruiterStatsServiceTest {

    private static final FinalSelectSettings DEFAULTS = FinalSelectSettings.defaults();
    private static final LocalDate MAY_FROM = LocalDate.of(2026, 5, 1);
    private static final LocalDate MAY_TO = LocalDate.of(2026, 5, 31);

    private static final List<InterviewRow> ROWS = List.of(
            row("c1@x.com", Round.R1, "2026-04-20", RowOutcome.PASS, "Recruiter A"),
            row("c1@x.com", Round.R2, "2026-05-05", RowOutcome.PASS, "Recruiter B"),
            row("c2@x.com", Round.R1, "2026-05-06", RowOutcome.FAIL, "Recruiter B"),
            row("c3@x.com", Round.R1, null, RowOutcome.PASS, "Recruiter B"));

    @Test
    void aCandidateKeepsTheRecruiterFromAnR1OutsideThePeriod() {
        List<RecruiterRow> rows = recruiterService().getRecruiterStats(MAY_FROM, MAY_TO, DEFAULTS, false);

        RecruiterRow a = rows.stream().filter(r -> r.recruiter().equals("Recruiter A")).findFirst().orElseThrow();
        assertEquals(1, a.candidates());
        assertEquals(1, a.interviews(), "only the May R2 is in the period");
        assertEquals(1, a.pending());
        assertEquals(1, a.recruiterMismatches());

        List<RecruiterCandidate> candidates =
                recruiterService().getRecruiterCandidates(MAY_FROM, MAY_TO, "recruiter a", DEFAULTS);
        assertEquals(List.of("c1@x.com"), candidates.stream().map(RecruiterCandidate::candidate).toList());
        assertEquals(FinalOutcome.PENDING, candidates.get(0).finalOutcome());
    }

    @Test
    void theInPeriodCandidatesAndOutcomesMatchPanelStats() {
        List<RecruiterRow> recruiterRows = recruiterService().getRecruiterStats(MAY_FROM, MAY_TO, DEFAULTS, false);
        StatsService.ComputedStats panel = new StatsService(mock(InterviewRepository.class),
                mock(PanelistRepository.class), store()).computeStats(MAY_FROM, MAY_TO,
                EnumSet.of(GroupDimension.PANELIST), DEFAULTS, false);

        // Undated rows drop out of both views; c3 (no date) is in neither.
        assertEquals(panel.profiles().size(), recruiterRows.stream().mapToInt(RecruiterRow::candidates).sum());
        long panelPending = panel.decisions().values().stream().filter(d -> d.outcome() == FinalOutcome.PENDING).count();
        long panelRejected = panel.decisions().values().stream().filter(d -> d.outcome() == FinalOutcome.REJECTED).count();
        assertEquals(panelPending, recruiterRows.stream().mapToInt(RecruiterRow::pending).sum());
        assertEquals(panelRejected, recruiterRows.stream().mapToInt(RecruiterRow::rejected).sum());
        assertEquals(2, recruiterRows.stream().mapToInt(RecruiterRow::interviews).sum());
    }

    private static RecruiterStatsService recruiterService() {
        return new RecruiterStatsService(mock(InterviewRepository.class), store());
    }

    private static ExcelUploadStore store() {
        ExcelUploadStore store = new ExcelUploadStore();
        store.replace("test.xlsx", ROWS);
        return store;
    }

    private static InterviewRow row(String candidate, Round round, String date, RowOutcome outcome, String scheduledBy) {
        return new InterviewRow("Panelist P", candidate, "", "Java", round, outcome,
                date == null ? null : LocalDate.parse(date), round + " Java", "", false, outcome.name(), scheduledBy);
    }
}
