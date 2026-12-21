package com.wissen.panelytics.service;

import com.fasterxml.jackson.databind.SerializationFeature;
import com.fasterxml.jackson.databind.json.JsonMapper;
import com.wissen.panelytics.api.dto.AggregatedRowResponse;
import com.wissen.panelytics.api.dto.InterviewDetailResponse;
import com.wissen.panelytics.api.dto.PendingCandidateResponse;
import com.wissen.panelytics.domain.model.FinalSelectSettings;
import com.wissen.panelytics.domain.model.GroupDimension;
import com.wissen.panelytics.domain.model.InterviewRow;
import com.wissen.panelytics.ingestion.ExcelUploadAdapter;
import com.wissen.panelytics.persistence.repository.InterviewRepository;
import com.wissen.panelytics.persistence.repository.PanelistRepository;
import org.junit.jupiter.api.Test;

import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.LocalDate;
import java.util.Comparator;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.Mockito.mock;

/**
 * Panel analytics must not change when features are added beside it (e.g. recruiter analysis).
 * This serializes what the panel endpoints return for the bundled sample workbook — every
 * Group By the dashboard uses, with and without pending in Hit Ratio, the Pending tab and every
 * panelist's drill-down — and compares it with a snapshot recorded before the change.
 *
 * <p>To re-record after a deliberate panel change: {@code mvn test -Dtest=PanelStatsRegressionTest
 * -Dregression.record=true}, then review the diff of the golden file like any other code change.
 */
class PanelStatsRegressionTest {

    private static final Path GOLDEN = Path.of("src/test/resources/regression/panel-stats-golden.json");
    private static final LocalDate FROM = LocalDate.of(2000, 1, 1);
    private static final LocalDate TO = LocalDate.of(2030, 12, 31);
    private static final LocalDate TODAY = LocalDate.of(2026, 12, 14);

    private static final List<Set<GroupDimension>> GROUP_BYS = List.of(
            EnumSet.of(GroupDimension.PANELIST),
            EnumSet.of(GroupDimension.SKILL),
            EnumSet.of(GroupDimension.ROUND),
            EnumSet.of(GroupDimension.DIRECTOR),
            EnumSet.of(GroupDimension.PANELIST, GroupDimension.SKILL),
            EnumSet.of(GroupDimension.ROUND, GroupDimension.SKILL),
            EnumSet.of(GroupDimension.PANELIST, GroupDimension.DIRECTOR),
            EnumSet.of(GroupDimension.PANELIST, GroupDimension.SKILL, GroupDimension.ROUND));

    @Test
    void panelOutputForTheSampleWorkbookIsUnchanged() throws Exception {
        String actual = snapshot();
        if (Boolean.getBoolean("regression.record")) {
            Files.createDirectories(GOLDEN.getParent());
            Files.writeString(GOLDEN, actual, StandardCharsets.UTF_8);
            return;
        }
        assertTrue(Files.exists(GOLDEN), "Golden file missing; record it with -Dregression.record=true");
        assertEquals(Files.readString(GOLDEN, StandardCharsets.UTF_8).replace("\r\n", "\n"), actual);
    }

    @Test
    void theScheduledByColumnDoesNotChangePanelOutput() throws Exception {
        List<InterviewRow> withRecruiters;
        try (InputStream in = PanelStatsRegressionTest.class.getResourceAsStream("/sample/sample_panel_stats.xlsx")) {
            withRecruiters = new ExcelUploadAdapter(in, "R1_R2", "TechEd").fetch();
        }
        assertTrue(withRecruiters.stream().anyMatch(r -> r.scheduledBy() != null), "the sample has Scheduled By");
        List<InterviewRow> withoutRecruiters = withRecruiters.stream()
                .map(r -> new InterviewRow(r.panelist(), r.candidate(), r.candidateName(), r.skill(), r.round(),
                        r.outcome(), r.interviewDate(), r.rawInterviewSetName(), r.finalStatusRaw(),
                        r.techEdUnassigned(), r.resultLabel()))
                .toList();

        for (Set<GroupDimension> groupBy : GROUP_BYS) {
            for (boolean includePending : new boolean[]{false, true}) {
                assertEquals(
                        statsResponse(serviceWith(withoutRecruiters), groupBy, FinalSelectSettings.defaults(), includePending),
                        statsResponse(serviceWith(withRecruiters), groupBy, FinalSelectSettings.defaults(), includePending),
                        groupBy + " includePending=" + includePending);
            }
        }
    }

    private static String snapshot() throws Exception {
        StatsService service = sampleService();
        FinalSelectSettings settings = FinalSelectSettings.defaults();
        Map<String, Object> out = new LinkedHashMap<>();

        for (Set<GroupDimension> groupBy : GROUP_BYS) {
            for (boolean includePending : new boolean[]{false, true}) {
                String key = "stats " + groupBy + " includePending=" + includePending;
                out.put(key, statsResponse(service, groupBy, settings, includePending));
            }
        }

        out.put("pending", service.getPending(FROM, TO, settings, TODAY).stream()
                .map(PendingCandidateResponse::from).toList());

        for (AggregatedRowResponse row : statsResponse(service, EnumSet.of(GroupDimension.PANELIST), settings, false)) {
            String panelist = row.email() != null ? row.email() : row.name();
            List<InterviewDetailResponse> details = service.getInterviewDetails(FROM, TO, panelist,
                    row.interviewSets(), null, settings).stream().map(InterviewDetailResponse::from).toList();
            out.put("rows " + panelist, details);
        }

        return JsonMapper.builder()
                .findAndAddModules()
                .enable(SerializationFeature.INDENT_OUTPUT)
                .enable(SerializationFeature.ORDER_MAP_ENTRIES_BY_KEYS)
                .build()
                .writeValueAsString(out)
                .replace("\r\n", "\n");
    }

    /** What StatsController#getStats returns, including its name ordering. */
    private static List<AggregatedRowResponse> statsResponse(StatsService service, Set<GroupDimension> groupBy,
                                                             FinalSelectSettings settings, boolean includePending) {
        StatsService.ComputedStats stats = service.computeStats(FROM, TO, groupBy, settings, includePending);
        return stats.rows().stream()
                .map(row -> AggregatedRowResponse.from(row, stats.benchmark()))
                .sorted(Comparator.comparing(AggregatedRowResponse::name, Comparator.nullsLast(String::compareToIgnoreCase)))
                .toList();
    }

    private static StatsService sampleService() throws Exception {
        List<InterviewRow> rows;
        try (InputStream in = PanelStatsRegressionTest.class.getResourceAsStream("/sample/sample_panel_stats.xlsx")) {
            rows = new ExcelUploadAdapter(in, "R1_R2", "TechEd").fetch();
        }
        return serviceWith(rows);
    }

    private static StatsService serviceWith(List<InterviewRow> rows) {
        ExcelUploadStore store = new ExcelUploadStore();
        store.replace("sample_panel_stats.xlsx", rows);
        return new StatsService(mock(InterviewRepository.class), mock(PanelistRepository.class), store);
    }
}
