package com.wissen.panelytics.service;

import com.wissen.panelytics.domain.model.FinalSelectSettings;
import com.wissen.panelytics.domain.model.InterviewDetail;
import com.wissen.panelytics.domain.model.InterviewRow;
import com.wissen.panelytics.domain.model.Round;
import com.wissen.panelytics.domain.model.RowOutcome;
import com.wissen.panelytics.persistence.repository.InterviewRepository;
import com.wissen.panelytics.persistence.repository.PanelistRepository;
import org.junit.jupiter.api.Test;

import java.time.LocalDate;
import java.util.List;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.mock;

/** The row-expansion drill-down must reconcile with the panelist row it expands. */
class StatsServiceTest {

    private static final LocalDate FROM = LocalDate.of(2026, 1, 1);
    private static final LocalDate TO = LocalDate.of(2026, 12, 31);
    private static final String UNASSIGNED = "Unassigned TechEd panelist";

    @Test
    void detailsForAPlainNamePanelistListOnlyThatPanelistsInterviews() {
        StatsService service = serviceWith(List.of(
                row("Panelist A", "c1@example.com", Round.R1, RowOutcome.PASS),
                row("Panelist A", "c1@example.com", Round.R2, RowOutcome.PASS),
                row("Panelist B", "c2@example.com", Round.R1, RowOutcome.FAIL),
                techEd(UNASSIGNED, "c1@example.com", true)));

        List<InterviewDetail> details = service.getInterviewDetails(FROM, TO, "Panelist A",
                List.of("Data Structures"), null, new FinalSelectSettings(false, true));

        // Same skill, same period: Panelist B's interview and the unassigned TechEd row stay out.
        assertEquals(2, details.size());
        assertEquals(List.of(Round.R1, Round.R2), details.stream().map(InterviewDetail::round).toList());
    }

    @Test
    void detailsForTheUnassignedTechEdBucketListOnlyItsRows() {
        StatsService service = serviceWith(List.of(
                row("Panelist A", "c1@example.com", Round.R1, RowOutcome.PASS),
                techEd(UNASSIGNED, "c1@example.com", true),
                techEd("Panelist T", "c2@example.com", false)));

        List<InterviewDetail> details = service.getInterviewDetails(FROM, TO, UNASSIGNED,
                List.of("Data Structures"), null, new FinalSelectSettings(false, true));

        assertEquals(1, details.size());
        assertEquals(Round.TECHED, details.get(0).round());
    }

    private static StatsService serviceWith(List<InterviewRow> rows) {
        ExcelUploadStore store = new ExcelUploadStore();
        store.replace("test.xlsx", rows);
        return new StatsService(mock(InterviewRepository.class), mock(PanelistRepository.class), store);
    }

    private static InterviewRow row(String panelist, String candidate, Round round, RowOutcome outcome) {
        return new InterviewRow(panelist, candidate, "", "Data Structures", round, outcome,
                LocalDate.of(2026, 7, 10), round + " Data Structures", "", false, outcome.name());
    }

    private static InterviewRow techEd(String panelist, String candidate, boolean unassigned) {
        return new InterviewRow(panelist, candidate, "", "Data Structures", Round.TECHED, RowOutcome.PASS,
                LocalDate.of(2026, 7, 12), "TechEd", "", unassigned, "Select");
    }
}
