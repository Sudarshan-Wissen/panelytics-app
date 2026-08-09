package com.wissen.panelytics.api.dto;

public record UploadResponse(
        Long batchId,
        int rowsIngested,
        int rowsExcluded,
        String message
) {
}
