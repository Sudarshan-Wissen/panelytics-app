package com.wissen.panelytics.ingestion;

import com.wissen.panelytics.domain.model.InterviewRow;

import java.util.List;

/**
 * Phase 4 (panelytics_production_architecture_plan.md §7) — TechEd
 * feedback live from Zoho Recruit. Not implemented: no API access yet
 * (Sunil/the Zoho admin team hasn't provided credentials as of this
 * writing). Same shape as {@link InterviewNinjaAdapter} — one class to
 * write once credentials exist, nothing else changes.
 *
 * <p>Also the natural future home for the Panel→Director mapping fetch, if
 * Zoho ends up being the source of truth for that instead of the admin
 * screen described in the architecture plan §0/§4.
 */
public class ZohoAdapter implements DataSourceAdapter {

    @Override
    public String sourceName() {
        return "zoho_recruit";
    }

    @Override
    public List<InterviewRow> fetch() throws IngestionException {
        throw new UnsupportedOperationException(
                "ZohoAdapter is a Phase 4 stub — no API credentials configured yet. " +
                "Use ExcelUploadAdapter until Zoho Recruit API access is available.");
    }
}
