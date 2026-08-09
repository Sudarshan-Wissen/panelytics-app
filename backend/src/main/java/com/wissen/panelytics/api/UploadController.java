package com.wissen.panelytics.api;

import com.wissen.panelytics.api.dto.UploadResponse;
import com.wissen.panelytics.domain.model.InterviewRow;
import com.wissen.panelytics.ingestion.ExcelUploadAdapter;
import com.wissen.panelytics.ingestion.IngestionException;
import com.wissen.panelytics.persistence.entity.InterviewEntity;
import com.wissen.panelytics.persistence.entity.UploadBatchEntity;
import com.wissen.panelytics.persistence.repository.InterviewRepository;
import com.wissen.panelytics.persistence.repository.UploadBatchRepository;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.time.Instant;
import java.util.List;

/**
 * Replaces the original tool's client-side handleFile()/parseExcelFile()
 * (panel_hit_ratio_tool.html) — the browser now just uploads the same
 * two-sheet workbook here instead of parsing it itself. Phase 1 of the
 * architecture plan: "Move upload handling server-side... This is the
 * inflection point."
 */
@RestController
public class UploadController {

    private final InterviewRepository interviewRepository;
    private final UploadBatchRepository uploadBatchRepository;

    public UploadController(InterviewRepository interviewRepository, UploadBatchRepository uploadBatchRepository) {
        this.interviewRepository = interviewRepository;
        this.uploadBatchRepository = uploadBatchRepository;
    }

    @PostMapping("/api/uploads")
    public UploadResponse upload(
            @RequestParam("file") MultipartFile file,
            @RequestParam("r1r2Sheet") String r1r2Sheet,
            @RequestParam(value = "techEdSheet", required = false) String techEdSheet,
            @RequestParam(value = "uploadedBy", required = false) String uploadedBy
    ) {
        UploadBatchEntity batch = new UploadBatchEntity();
        batch.setFilename(file.getOriginalFilename());
        batch.setUploadedBy(uploadedBy);
        batch.setUploadedAt(Instant.now());
        batch.setSource("excel_upload");
        batch.setStatus("IN_PROGRESS");
        batch = uploadBatchRepository.save(batch);

        try {
            ExcelUploadAdapter adapter = new ExcelUploadAdapter(file.getInputStream(), r1r2Sheet, techEdSheet);
            List<InterviewRow> rows = adapter.fetch();

            Long batchId = batch.getId();
            List<InterviewEntity> entities = rows.stream().map(r -> toEntity(r, batchId)).toList();
            interviewRepository.saveAll(entities);

            batch.setRowCount(entities.size());
            batch.setStatus("COMPLETED");
            uploadBatchRepository.save(batch);

            return new UploadResponse(batch.getId(), entities.size(), 0,
                    "Ingested " + entities.size() + " rows from " + file.getOriginalFilename());

        } catch (IngestionException | java.io.IOException e) {
            batch.setStatus("FAILED");
            uploadBatchRepository.save(batch);
            return new UploadResponse(batch.getId(), 0, 0, "Ingestion failed: " + e.getMessage());
        }
    }

    private static InterviewEntity toEntity(InterviewRow r, Long batchId) {
        InterviewEntity e = new InterviewEntity();
        e.setPanelist(r.panelist());
        e.setCandidate(r.candidate());
        e.setCandidateName(r.candidateName());
        e.setSkill(r.skill());
        e.setRound(r.round());
        e.setOutcome(r.outcome());
        e.setInterviewDate(r.interviewDate());
        e.setRawInterviewSetName(r.rawInterviewSetName());
        e.setFinalStatusRaw(r.finalStatusRaw());
        e.setTechEdUnassigned(r.techEdUnassigned());
        e.setSource("excel_upload");
        e.setUploadBatchId(batchId);
        return e;
    }
}
