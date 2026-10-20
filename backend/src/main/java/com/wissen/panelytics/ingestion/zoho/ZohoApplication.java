package com.wissen.panelytics.ingestion.zoho;

import java.time.OffsetDateTime;

/**
 * One Zoho Recruit Application record, as returned by the Applications search API — raw and
 * unvalidated; {@link com.wissen.panelytics.ingestion.ZohoAdapter#toRow} decides whether it becomes an InterviewRow. A
 * candidate email can have several applications. Every field may be null.
 *
 * @param id                Zoho's Application ID — the duplicate-prevention key
 * @param statusUpdatedTime {@code Status_Updated_Time}; null when Zoho sends none or it
 *                          cannot be parsed
 */
public record ZohoApplication(
        String id,
        String email,
        String applicationStatus,
        OffsetDateTime statusUpdatedTime
) {
}
