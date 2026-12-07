package com.wissen.panelytics.api.dto;

/**
 * What GET /api/uploads/current reports about the workbook the dashboard is showing.
 * {@code defaultWorkbook} is true for the startup sample (panelytics.ingestion.default-workbook)
 * until a user uploads their own file. Dates are ISO, null when no row has one.
 */
public record CurrentWorkbookResponse(
        String filename,
        int rowCount,
        boolean defaultWorkbook,
        String earliestInterviewDate,
        String latestInterviewDate
) {
}
