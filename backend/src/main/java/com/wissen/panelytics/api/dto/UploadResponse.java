package com.wissen.panelytics.api.dto;

/**
 * {@code earliestInterviewDate}/{@code latestInterviewDate} (ISO dates, null when no row has a
 * date) let the dashboard widen its Time Period to cover the uploaded file, so a freshly
 * uploaded older workbook isn't hidden by the default Last 30 Days.
 */
public record UploadResponse(
        Long batchId,
        int rowsIngested,
        int rowsExcluded,
        String message,
        String earliestInterviewDate,
        String latestInterviewDate
) {
}
