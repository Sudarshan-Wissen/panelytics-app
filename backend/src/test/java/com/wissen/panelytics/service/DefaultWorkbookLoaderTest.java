package com.wissen.panelytics.service;

import org.junit.jupiter.api.Test;
import org.springframework.core.io.DefaultResourceLoader;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

class DefaultWorkbookLoaderTest {

    private static final String SAMPLE = "classpath:sample/sample_panel_stats.xlsx";

    private static DefaultWorkbookLoader loader(ExcelUploadStore store, String location) {
        return new DefaultWorkbookLoader(store, new DefaultResourceLoader(), location, "R1_R2", "TechEd");
    }

    @Test
    void loadsTheBundledSampleAndMarksItAsTheDefault() {
        ExcelUploadStore store = new ExcelUploadStore();
        loader(store, SAMPLE).loadOnStartup();

        assertTrue(store.hasData());
        assertTrue(store.isDefaultWorkbook());
        assertEquals("sample_panel_stats.xlsx", store.filename());
        assertNotNull(store.earliestInterviewDate());
    }

    @Test
    void anUploadReplacesTheDefault() {
        ExcelUploadStore store = new ExcelUploadStore();
        loader(store, SAMPLE).loadOnStartup();
        store.replace("mine.xlsx", store.rows());

        assertFalse(store.isDefaultWorkbook());
        assertEquals("mine.xlsx", store.filename());
    }

    @Test
    void emptyLocationIsOff() {
        ExcelUploadStore store = new ExcelUploadStore();
        loader(store, "").loadOnStartup();
        assertFalse(store.hasData());
    }

    @Test
    void missingOrBrokenWorkbookIsSkippedNotFatal() {
        ExcelUploadStore store = new ExcelUploadStore();
        loader(store, "classpath:sample/does-not-exist.xlsx").loadOnStartup();
        assertFalse(store.hasData());

        new DefaultWorkbookLoader(store, new DefaultResourceLoader(), SAMPLE, "NoSuchSheet", "TechEd").loadOnStartup();
        assertFalse(store.hasData());
    }

    @Test
    void neverOverwritesDataAlreadyLoaded() {
        ExcelUploadStore store = new ExcelUploadStore();
        loader(store, SAMPLE).loadOnStartup();
        store.replace("mine.xlsx", store.rows());
        int rows = store.rows().size();

        loader(store, SAMPLE).loadOnStartup();
        assertEquals("mine.xlsx", store.filename());
        assertEquals(rows, store.rows().size());
    }
}
