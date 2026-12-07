package com.wissen.panelytics.service;

import com.wissen.panelytics.domain.model.InterviewRow;
import com.wissen.panelytics.ingestion.ExcelUploadAdapter;
import com.wissen.panelytics.ingestion.IngestionException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.core.io.Resource;
import org.springframework.core.io.ResourceLoader;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.InputStream;
import java.util.List;

/**
 * Loads panelytics.ingestion.default-workbook into {@link ExcelUploadStore} at startup, so a
 * freshly signed-in user sees numbers instead of an empty dashboard. It goes through the same
 * {@link ExcelUploadAdapter} as an upload (TechEd from the sheet, never Zoho) and is replaced by
 * the first real upload. A missing or unreadable workbook is logged and skipped; it never stops
 * the app starting. Empty location = off.
 */
@Component
public class DefaultWorkbookLoader {

    private static final Logger log = LoggerFactory.getLogger(DefaultWorkbookLoader.class);

    private final ExcelUploadStore store;
    private final ResourceLoader resourceLoader;
    private final String location;
    private final String r1r2Sheet;
    private final String techEdSheet;

    public DefaultWorkbookLoader(ExcelUploadStore store, ResourceLoader resourceLoader,
                                 @Value("${panelytics.ingestion.default-workbook.location:}") String location,
                                 @Value("${panelytics.ingestion.default-workbook.r1r2-sheet:R1_R2_Interviews}") String r1r2Sheet,
                                 @Value("${panelytics.ingestion.default-workbook.teched-sheet:TechEd}") String techEdSheet) {
        this.store = store;
        this.resourceLoader = resourceLoader;
        this.location = location == null ? "" : location.trim();
        this.r1r2Sheet = r1r2Sheet;
        this.techEdSheet = techEdSheet;
    }

    @EventListener(ApplicationReadyEvent.class)
    public void loadOnStartup() {
        if (location.isEmpty() || store.hasData()) {
            return;
        }
        Resource resource = resourceLoader.getResource(location);
        if (!resource.exists()) {
            log.warn("Default workbook {} not found; the dashboard starts empty", location);
            return;
        }
        try (InputStream in = resource.getInputStream()) {
            List<InterviewRow> rows = new ExcelUploadAdapter(in, r1r2Sheet, techEdSheet).fetch();
            store.replace(resource.getFilename(), rows, true);
            log.info("Loaded default workbook {} ({} rows)", resource.getFilename(), rows.size());
        } catch (IngestionException | IOException e) {
            log.warn("Default workbook {} could not be loaded: {}", location, e.getMessage());
        }
    }
}
