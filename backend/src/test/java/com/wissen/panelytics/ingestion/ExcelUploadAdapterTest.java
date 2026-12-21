package com.wissen.panelytics.ingestion;

import com.wissen.panelytics.domain.model.InterviewRow;
import com.wissen.panelytics.domain.model.Round;
import com.wissen.panelytics.domain.model.RowOutcome;
import com.wissen.panelytics.ingestion.zoho.ZohoTestSupport;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.xssf.usermodel.XSSFWorkbook;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;

import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.util.List;
import java.util.Set;

import static com.wissen.panelytics.ingestion.zoho.ZohoTestSupport.queryParam;
import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;

/** TechEd from the TechEd sheet vs. from Zoho; Zoho is a local mock server. */
class ExcelUploadAdapterTest {

    private static final String A = "candidate.a@example.com";
    private static final String B = "candidate.b@example.com";
    private static final String PANELIST = "panelist.p@example.com";
    private static final String TECHED_PANELIST = "panelist.t@example.com";

    private final ZohoTestSupport zoho = new ZohoTestSupport();

    @AfterEach
    void tearDown() throws Exception {
        zoho.close();
    }

    @Test
    void zohoModeLooksUpTheR1R2CandidateEmailsAndIgnoresTheTechEdSheet() throws Exception {
        zoho.enqueueToken("token-1", 3600);
        zoho.enqueuePage(false, new String[]{"1001", A, "TechED Select", "2026-09-10T10:00:00+05:30"});

        List<InterviewRow> rows = new ExcelUploadAdapter(workbook(), "R1_R2", "TechEd", zoho.client).fetch();

        zoho.takeTokenRequest();
        String criteria = queryParam(zoho.takeSearchRequest(), "criteria");
        assertTrue(criteria.startsWith("Email:in:"));
        assertEquals(Set.of(A, B), Set.of(criteria.substring("Email:in:".length()).split(",")));

        List<InterviewRow> techEd = techEd(rows);
        assertEquals(1, techEd.size()); // only Zoho's decision — the sheet's reject for B is not read
        InterviewRow row = techEd.get(0);
        assertEquals(A, row.candidate());
        assertEquals(RowOutcome.PASS, row.outcome());
        assertEquals(TECHED_PANELIST, row.panelist()); // from the R1/R2 sheet's Teched column
        assertEquals("Java Revamped", row.skill());
    }

    @Test
    void sheetModeStillReadsTheTechEdSheet() throws Exception {
        List<InterviewRow> rows = new ExcelUploadAdapter(workbook(), "R1_R2", "TechEd").fetch();

        List<InterviewRow> techEd = techEd(rows);
        assertEquals(1, techEd.size());
        assertEquals(B, techEd.get(0).candidate());
        assertEquals(RowOutcome.FAIL, techEd.get(0).outcome());
        zoho.assertRequestCount(0);
    }

    @Test
    void headersMatchIgnoringCaseSoATitleCaseTechEdColumnStillAttributesTheTechEdPanelist() throws Exception {
        // Real workbooks (sample_panel_stats.xlsx) spell the column "TechEd", not "Teched", and use plain
        // names as interviewers. An exact header match left every TechEd row unassigned.
        InputStream workbook;
        try (XSSFWorkbook wb = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            Sheet r1r2 = wb.createSheet("R1_R2");
            write(r1r2, 0, "Interviewer", "candidate", "Interview Set Name", "RESULT", "TechEd", "Interview");
            write(r1r2, 1, "Panelist P", A, "R2 Java Revamped", "HIRE", "Panelist T", "01-Sep-26");
            Sheet techEd = wb.createSheet("TechEd");
            write(techEd, 0, "CandidateEmail", "TechED Decision", "Candidate Name", "Final Status", "Profile Shared Date");
            write(techEd, 1, A, "TechEd Select", "", "", "05-Sep-26");
            wb.write(out);
            workbook = new ByteArrayInputStream(out.toByteArray());
        }

        List<InterviewRow> rows = new ExcelUploadAdapter(workbook, "R1_R2", "TechEd").fetch();

        InterviewRow r2 = rows.stream().filter(r -> r.round() == Round.R2).findFirst().orElseThrow();
        assertEquals("Panelist P", r2.panelist());
        assertEquals(RowOutcome.PASS, r2.outcome());
        List<InterviewRow> techEd = techEd(rows);
        assertEquals(1, techEd.size());
        assertEquals("Panelist T", techEd.get(0).panelist());
        assertFalse(techEd.get(0).techEdUnassigned());
    }

    @Test
    void scheduledByIsReadTrimmedFromTheR1R2SheetAndBlankBecomesNull() throws Exception {
        InputStream workbook = r1r2Workbook(
                new String[]{"Interviewer", "Candidate", "Interview Set Name", "Result", "Interview", "Scheduled By"},
                new String[]{PANELIST, A, "R1 Java", "HIRE", "01-Sep-26", "  Recruiter A  "},
                new String[]{PANELIST, B, "R1 Java", "REJECT", "01-Sep-26", "   "});

        List<InterviewRow> rows = new ExcelUploadAdapter(workbook, "R1_R2", "TechEd").fetch();

        assertEquals("Recruiter A", rows.stream().filter(r -> r.candidate().equals(A)).findFirst().orElseThrow().scheduledBy());
        assertNull(rows.stream().filter(r -> r.candidate().equals(B)).findFirst().orElseThrow().scheduledBy());
        assertNull(techEd(rows).get(0).scheduledBy(), "TechEd rows never carry a recruiter");
    }

    @Test
    void aMissingScheduledByColumnStillUploadsWithNoRecruiter() throws Exception {
        List<InterviewRow> rows = new ExcelUploadAdapter(workbook(), "R1_R2", "TechEd").fetch();

        assertEquals(3, rows.size());
        assertTrue(rows.stream().allMatch(r -> r.scheduledBy() == null));
    }

    /** An R1/R2 sheet with the given header and rows, plus a TechEd sheet with one reject for B. */
    private static InputStream r1r2Workbook(String[] header, String[]... rows) throws Exception {
        try (XSSFWorkbook wb = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            Sheet r1r2 = wb.createSheet("R1_R2");
            write(r1r2, 0, header);
            for (int i = 0; i < rows.length; i++) {
                write(r1r2, i + 1, rows[i]);
            }
            Sheet techEd = wb.createSheet("TechEd");
            write(techEd, 0, "CandidateEmail", "TechED Decision", "Candidate Name", "Final Status", "Profile Shared Date");
            write(techEd, 1, B, "TechEd Reject", "", "", "05-Sep-26");
            wb.write(out);
            return new ByteArrayInputStream(out.toByteArray());
        }
    }

    @Test
    void zohoFailureFailsTheUpload() {
        zoho.enqueueToken("token-1", 3600);
        zoho.enqueueJson(500, "{\"code\":\"INTERNAL_ERROR\"}");

        IngestionException e = assertThrows(IngestionException.class,
                () -> new ExcelUploadAdapter(workbook(), "R1_R2", null, zoho.client).fetch());
        assertEquals("Zoho Recruit API error (HTTP 500) (INTERNAL_ERROR)", e.getMessage());
    }

    private static List<InterviewRow> techEd(List<InterviewRow> rows) {
        return rows.stream().filter(r -> r.round() == Round.TECHED).toList();
    }

    /** R1/R2: A (Teched panelist set) and B. TechEd sheet: a reject for B only. */
    private static InputStream workbook() throws Exception {
        try (XSSFWorkbook wb = new XSSFWorkbook(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            Sheet r1r2 = wb.createSheet("R1_R2");
            write(r1r2, 0, "Interviewer", "Candidate", "Interview Set Name", "Result", "Teched", "Interview");
            write(r1r2, 1, PANELIST, A, "R1 Java Revamped", "HIRE", TECHED_PANELIST, "01-Sep-26");
            write(r1r2, 2, PANELIST, B, "R1 Python", "HIRE", "", "01-Sep-26");
            Sheet techEd = wb.createSheet("TechEd");
            write(techEd, 0, "CandidateEmail", "TechED Decision", "Candidate Name", "Final Status", "Profile Shared Date");
            write(techEd, 1, B, "TechEd Reject", "", "", "05-Sep-26");
            wb.write(out);
            return new ByteArrayInputStream(out.toByteArray());
        }
    }

    private static void write(Sheet sheet, int rowNum, String... values) {
        Row row = sheet.createRow(rowNum);
        for (int c = 0; c < values.length; c++) {
            row.createCell(c).setCellValue(values[c]);
        }
    }
}
