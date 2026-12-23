package com.wissen.panelytics.api;

import com.wissen.panelytics.api.dto.CurrentWorkbookResponse;
import com.wissen.panelytics.api.dto.UploadResponse;
import com.wissen.panelytics.domain.model.InterviewRow;
import com.wissen.panelytics.ingestion.ExcelUploadAdapter;
import com.wissen.panelytics.ingestion.IngestionException;
import com.wissen.panelytics.ingestion.zoho.ZohoRecruitClient;
import com.wissen.panelytics.service.ExcelUploadStore;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.time.LocalDate;
import java.util.List;

/**
 * Replaces the original tool's client-side handleFile()/parseExcelFile()
 * (panel_hit_ratio_tool.html) — the browser now just uploads the same
 * two-sheet workbook here instead of parsing it itself. Phase 1 of the
 * architecture plan: "Move upload handling server-side... This is the
 * inflection point."
 *
 * <p>Product decision: this is a session-based preview path, not a
 * persistence path — the parsed rows go into {@link ExcelUploadStore} (in
 * memory, this process only), never into the database. A new upload
 * replaces the previous one outright. The database stays reserved for live
 * API ingestion (Interview Ninja / Zoho, Phase 4) once those adapters exist.
 *
 * <p>TechEd source toggle: the {@code techedFromZoho} request param (default false
 * reads the workbook's TechEd sheet; true looks the R1/R2 candidates up in Zoho Recruit).
 */
@RestController
public class UploadController {

    private static final Logger log = LoggerFactory.getLogger(UploadController.class);

    private final ExcelUploadStore excelUploadStore;
    private final ZohoRecruitClient zohoRecruitClient;

    public UploadController(ExcelUploadStore excelUploadStore, ZohoRecruitClient zohoRecruitClient) {
        this.excelUploadStore = excelUploadStore;
        this.zohoRecruitClient = zohoRecruitClient;
    }

    @PostMapping("/api/uploads")
    public UploadResponse upload(
            @RequestParam("file") MultipartFile file,
            @RequestParam("r1r2Sheet") String r1r2Sheet,
            @RequestParam(value = "techEdSheet", required = false) String techEdSheet,
            @RequestParam(value = "techedFromZoho", defaultValue = "false") boolean techEdFromZoho
    ) {
        long started = System.nanoTime();
        try {
            ExcelUploadAdapter adapter = new ExcelUploadAdapter(file.getInputStream(), r1r2Sheet, techEdSheet,
                    techEdFromZoho ? zohoRecruitClient : null);
            List<InterviewRow> rows = adapter.fetch();

            long batchId = excelUploadStore.replace(file.getOriginalFilename(), rows);
            // Counts and timings only: the workbook holds candidate and panelist data.
            log.info("Excel upload {} accepted: {} KB, {} rows, TechEd from {}, {} ms",
                    batchId, file.getSize() / 1024, rows.size(), techEdFromZoho ? "Zoho" : "sheet",
                    StatsController.elapsedMs(started));

            LocalDate earliest = excelUploadStore.earliestInterviewDate();
            LocalDate latest = excelUploadStore.latestInterviewDate();
            return new UploadResponse(batchId, rows.size(), 0,
                    "Ingested " + rows.size() + " rows from " + file.getOriginalFilename(),
                    earliest == null ? null : earliest.toString(),
                    latest == null ? null : latest.toString());

        } catch (IngestionException | java.io.IOException e) {
            log.warn("Excel upload failed (TechEd source: {}): {}", techEdFromZoho ? "Zoho" : "sheet", e.getMessage());
            return new UploadResponse(0L, 0, 0, "Ingestion failed: " + e.getMessage(), null, null);
        }
    }

    /**
     * The workbook the dashboard is currently showing — a user upload, or the startup default
     * (DefaultWorkbookLoader) — so the dashboard can show data straight after sign-in.
     * 204 when nothing is loaded.
     */
    @GetMapping("/api/uploads/current")
    public ResponseEntity<CurrentWorkbookResponse> current() {
        if (!excelUploadStore.hasData()) {
            return ResponseEntity.noContent().build();
        }
        LocalDate earliest = excelUploadStore.earliestInterviewDate();
        LocalDate latest = excelUploadStore.latestInterviewDate();
        return ResponseEntity.ok(new CurrentWorkbookResponse(
                excelUploadStore.filename(),
                excelUploadStore.rows().size(),
                excelUploadStore.isDefaultWorkbook(),
                earliest == null ? null : earliest.toString(),
                latest == null ? null : latest.toString()));
    }
}
