package com.wissen.panelytics.ingestion;

/** Wraps any failure to parse or fetch source data — bad file format, unreachable API, malformed row, etc. */
public class IngestionException extends Exception {
    public IngestionException(String message) {
        super(message);
    }

    public IngestionException(String message, Throwable cause) {
        super(message, cause);
    }
}
