package com.wissen.panelytics.ingestion;

import com.wissen.panelytics.domain.ResultMapper;
import com.wissen.panelytics.domain.ResultStatusLabeler;
import com.wissen.panelytics.domain.RoundDetector;
import com.wissen.panelytics.domain.SkillExtractor;
import com.wissen.panelytics.domain.model.InterviewRow;
import com.wissen.panelytics.domain.model.Round;
import com.wissen.panelytics.domain.model.RowOutcome;
import com.wissen.panelytics.ingestion.zoho.ZohoRecruitClient;
import org.apache.poi.ss.usermodel.Cell;
import org.apache.poi.ss.usermodel.CellType;
import org.apache.poi.ss.usermodel.DateUtil;
import org.apache.poi.ss.usermodel.Row;
import org.apache.poi.ss.usermodel.Sheet;
import org.apache.poi.ss.usermodel.Workbook;
import org.apache.poi.ss.usermodel.WorkbookFactory;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import java.io.InputStream;
import java.time.LocalDate;
import java.time.format.DateTimeFormatter;
import java.time.format.DateTimeParseException;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Excel/CSV ingestion — today's only DataSourceAdapter implementation, and
 * the direct successor to the original tool's client-side PapaParse/SheetJS
 * parsing (parseCsvFile/parseExcelFile/processRowsArray in
 * panel_hit_ratio_tool.html). The two-sheet shape (R1/R2 + TechEd) and the
 * TechEd-attribution-via-the-"Teched"-column join are carried over exactly,
 * per PANELYTICS_CONTEXT.md §5.
 *
 * <p>NOTE: written against Apache POI's SS (spreadsheet-agnostic) API.
 * Not compiled in the sandbox this was authored in — no route to Maven
 * Central there — so treat this as reviewed-but-unverified until `mvn
 * test` runs somewhere with normal internet access. The domain package
 * this calls into (RoundDetector, SkillExtractor, ResultMapper) IS verified
 * — see README "Verification".
 */
public class ExcelUploadAdapter implements DataSourceAdapter {

    private static final Logger log = LoggerFactory.getLogger(ExcelUploadAdapter.class);
    private static final DateTimeFormatter DD_MON_YY = DateTimeFormatter.ofPattern("dd-MMM-yy", Locale.ENGLISH);

    private final InputStream workbookStream;
    private final String r1r2SheetName;
    private final String techEdSheetName; // nullable — TechEd sheet is optional per upload
    private final ZohoRecruitClient zohoClient; // nullable — null means TechEd comes from the sheet

    public ExcelUploadAdapter(InputStream workbookStream, String r1r2SheetName, String techEdSheetName) {
        this(workbookStream, r1r2SheetName, techEdSheetName, null);
    }

    /**
     * With a non-null {@code zohoClient}, TechEd rows come from Zoho Recruit — every R1/R2
     * candidate email is looked up through {@link ZohoAdapter} — and the TechEd sheet is not read.
     */
    public ExcelUploadAdapter(InputStream workbookStream, String r1r2SheetName, String techEdSheetName,
                              ZohoRecruitClient zohoClient) {
        this.workbookStream = workbookStream;
        this.r1r2SheetName = r1r2SheetName;
        this.techEdSheetName = techEdSheetName;
        this.zohoClient = zohoClient;
    }

    @Override
    public String sourceName() {
        return "excel_upload";
    }

    @Override
    public List<InterviewRow> fetch() throws IngestionException {
        try (Workbook workbook = WorkbookFactory.create(workbookStream)) {
            Sheet r1r2Sheet = workbook.getSheet(r1r2SheetName);
            if (r1r2Sheet == null) {
                throw new IngestionException("R1/R2 sheet '" + r1r2SheetName + "' not found in workbook");
            }

            List<InterviewRow> rows = new ArrayList<>();
            // candidate email (lowercased) -> assigned panelist, from the R1/R2
            // sheet's "Teched" column — the only place TechEd attribution comes
            // from, since the TechEd sheet itself has no interviewer column.
            Map<String, String> techEdAssignment = new HashMap<>();
            // candidate email (lowercased) -> skill, so TechEd rows (which have
            // no Interview Set Name of their own) inherit it from R1/R2.
            Map<String, String> candidateSkill = new HashMap<>();

            HeaderIndex r1r2Header = HeaderIndex.of(r1r2Sheet.getRow(0));
            for (Row row : r1r2Sheet) {
                if (row.getRowNum() == 0) continue; // header
                String interviewer = str(row, r1r2Header.get("Interviewer"));
                String candidate = str(row, r1r2Header.get("Candidate"));
                String rawSetName = str(row, r1r2Header.get("Interview Set Name"));
                String rawResult = str(row, r1r2Header.get("Result"));
                String techedAssignee = str(row, r1r2Header.get("Teched"));
                String scheduledBy = str(row, r1r2Header.get("Scheduled By"));

                if (candidate == null || candidate.isBlank() || interviewer == null || interviewer.isBlank()) {
                    continue; // can't join without both — surfaced as a warning at the service layer
                }
                String candidateEmail = candidate.trim().toLowerCase(Locale.ROOT);

                Round round = RoundDetector.detect(rawSetName).orElse(null);
                if (round == null || round == Round.TECHED) continue; // this sheet is R1/R2 only
                String skill = SkillExtractor.extract(rawSetName);
                candidateSkill.put(candidateEmail, skill);

                if (techedAssignee != null && !techedAssignee.isBlank()) {
                    techEdAssignment.put(candidateEmail, techedAssignee.trim());
                }

                RowOutcome outcome = ResultMapper.mapR1R2Result(rawResult).orElse(null);
                if (outcome == null) continue; // NA / unrecognized — excluded, surfaced as a warning upstream

                LocalDate date = parseDate(row, r1r2Header.get("Interview"));
                rows.add(new InterviewRow(interviewer.trim(), candidateEmail, "", skill, round, outcome,
                        date, rawSetName, "", false, ResultStatusLabeler.r1r2Label(rawResult),
                        scheduledBy == null || scheduledBy.isBlank() ? null : scheduledBy.trim()));
            }

            if (zohoClient != null) {
                // TechEd from Zoho: look up every R1/R2 candidate email, attributing skill and
                // panelist from the same maps the sheet path uses below.
                List<InterviewRow> techEdRows =
                        new ZohoAdapter(zohoClient, candidateSkill.keySet(), candidateSkill, techEdAssignment).fetch();
                log.info("TechEd from Zoho: {} rows (TechEd decisions) for {} R1/R2 candidates",
                        techEdRows.size(), candidateSkill.size());
                rows.addAll(techEdRows);
            } else if (techEdSheetName != null && !techEdSheetName.isBlank()) {
                Sheet techEdSheet = workbook.getSheet(techEdSheetName);
                if (techEdSheet == null) {
                    throw new IngestionException("TechEd sheet '" + techEdSheetName + "' not found in workbook");
                }
                HeaderIndex techEdHeader = HeaderIndex.of(techEdSheet.getRow(0));
                for (Row row : techEdSheet) {
                    if (row.getRowNum() == 0) continue;
                    String candidate = str(row, techEdHeader.get("CandidateEmail"));
                    if (candidate == null || candidate.isBlank()) continue;
                    String candidateEmail = candidate.trim().toLowerCase(Locale.ROOT);

                    String rawDecision = str(row, techEdHeader.get("TechED Decision"));
                    RowOutcome outcome = ResultMapper.mapTechEdDecision(rawDecision).orElse(null);
                    if (outcome == null) continue; // "Scheduled" or unrecognized — excluded

                    String assignedPanelist = techEdAssignment.get(candidateEmail);
                    boolean unassigned = assignedPanelist == null;
                    String panelist = unassigned ? "Unassigned TechEd panelist" : assignedPanelist;

                    String candidateName = str(row, techEdHeader.get("Candidate Name"));
                    String finalStatus = str(row, techEdHeader.get("Final Status"));
                    String skill = candidateSkill.getOrDefault(candidateEmail, "");
                    LocalDate date = parseDate(row, techEdHeader.get("Profile Shared Date"));

                    rows.add(new InterviewRow(panelist, candidateEmail, candidateName == null ? "" : candidateName,
                            skill, Round.TECHED, outcome, date, "TechEd", finalStatus == null ? "" : finalStatus,
                            unassigned, ResultStatusLabeler.techEdLabel(rawDecision)));
                }
            }

            return rows;
        } catch (IngestionException e) {
            throw e;
        } catch (Exception e) {
            throw new IngestionException("Failed to parse workbook: " + e.getMessage(), e);
        }
    }

    private static String str(Row row, Integer columnIndex) {
        if (columnIndex == null) return null;
        Cell cell = row.getCell(columnIndex);
        if (cell == null) return null;
        return switch (cell.getCellType()) {
            case STRING -> cell.getStringCellValue();
            case NUMERIC -> DateUtil.isCellDateFormatted(cell)
                    ? cell.getLocalDateTimeCellValue().toString()
                    : String.valueOf(cell.getNumericCellValue());
            case BOOLEAN -> String.valueOf(cell.getBooleanCellValue());
            default -> null;
        };
    }

    /**
     * Handles both a native Excel date cell and the "DD-Mon-YY" text format
     * documented for the R1/R2 sheet's Interview column
     * (PANELYTICS_CONTEXT.md §5). Falls back to null rather than throwing —
     * a row with no parseable date still counts everywhere except the Data
     * Coverage date-range display.
     */
    private static LocalDate parseDate(Row row, Integer columnIndex) {
        if (columnIndex == null) return null;
        Cell cell = row.getCell(columnIndex);
        if (cell == null) return null;
        if (cell.getCellType() == CellType.NUMERIC && DateUtil.isCellDateFormatted(cell)) {
            return cell.getLocalDateTimeCellValue().toLocalDate();
        }
        String text = str(row, columnIndex);
        if (text == null || text.isBlank()) return null;
        try {
            return LocalDate.parse(text.trim(), DD_MON_YY);
        } catch (DateTimeParseException e) {
            return null;
        }
    }

    /**
     * Maps header cell text -> column index, so column order in the workbook doesn't matter.
     * Matching ignores case: real workbooks spell the TechEd-panelist column "TechEd" where the
     * spec says "Teched", and an exact match silently credited every TechEd row to
     * "Unassigned TechEd panelist".
     */
    private static final class HeaderIndex {
        private final Map<String, Integer> indexByName = new HashMap<>();

        static HeaderIndex of(Row headerRow) {
            HeaderIndex idx = new HeaderIndex();
            if (headerRow == null) return idx;
            for (Cell cell : headerRow) {
                if (cell.getCellType() == CellType.STRING) {
                    idx.indexByName.put(key(cell.getStringCellValue()), cell.getColumnIndex());
                }
            }
            return idx;
        }

        Integer get(String name) {
            return indexByName.get(key(name));
        }

        private static String key(String header) {
            return header.trim().toLowerCase(Locale.ROOT);
        }
    }
}
