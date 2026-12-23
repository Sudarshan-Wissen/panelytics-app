package com.wissen.panelytics.ingestion;

import com.wissen.panelytics.domain.ResultMapper;
import com.wissen.panelytics.domain.ResultStatusLabeler;
import com.wissen.panelytics.domain.model.InterviewRow;
import com.wissen.panelytics.domain.model.Round;
import com.wissen.panelytics.domain.model.RowOutcome;
import com.wissen.panelytics.ingestion.zoho.ZohoApplication;
import com.wissen.panelytics.ingestion.zoho.ZohoRecruitClient;

import java.util.Collection;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;

/**
 * Phase 4 (docs/ROADMAP.md, phase 4) — TechEd decisions live from
 * Zoho Recruit's Applications API (docs/FUNCTIONAL_SPEC.md, "API mode sources"). Like
 * {@link ExcelUploadAdapter} it is built per run with that run's inputs: the candidate
 * emails to look up, plus the R1/R2-derived skill and TechEd-panelist maps that the
 * Excel adapter builds from its own R1/R2 sheet.
 *
 * <p>Each application becomes one TECHED row, mapped exactly like the Excel TechEd sheet:
 * {@code Application_Status} goes through {@link ResultMapper#mapTechEdDecision} (contains
 * SELECT → pass, REJECT/KG/KNOWLEDGE → fail, anything else excluded), the date is
 * {@code Status_Updated_Time} (null if Zoho has none), and the panelist falls back to
 * "Unassigned TechEd panelist" when no R1/R2 row names one. Several applications for one
 * email are kept as separate rows; CandidateProfileBuilder flags conflicting decisions.
 *
 * <p>Live today only through Excel upload's "Fetch TechEd from Zoho" option, and nothing it
 * fetches is stored. API-mode plug-in point: the scheduled ingestion job reuses it unchanged
 * and persists its rows; that job and the ZOHO_* credentials are what activate it.
 */
public class ZohoAdapter implements DataSourceAdapter {

    /** Same bucket name ExcelUploadAdapter uses for an unattributed TechEd row. */
    static final String UNASSIGNED_TECHED_PANELIST = "Unassigned TechEd panelist";

    private final ZohoRecruitClient client;
    private final Collection<String> candidateEmails;
    private final Map<String, String> candidateSkill;
    private final Map<String, String> techEdAssignment;

    /**
     * @param candidateSkill   lowercased candidate email → skill from their R1/R2 rows
     * @param techEdAssignment lowercased candidate email → TechEd panelist from R1/R2's "Teched" column
     */
    public ZohoAdapter(ZohoRecruitClient client, Collection<String> candidateEmails,
                       Map<String, String> candidateSkill, Map<String, String> techEdAssignment) {
        this.client = client;
        this.candidateEmails = candidateEmails;
        this.candidateSkill = candidateSkill;
        this.techEdAssignment = techEdAssignment;
    }

    @Override
    public String sourceName() {
        return "zoho_recruit";
    }

    @Override
    public List<InterviewRow> fetch() throws IngestionException {
        return fetchApplications().stream()
                .map(this::toRow)
                .flatMap(Optional::stream)
                .toList();
    }

    public List<ZohoApplication> fetchApplications() throws IngestionException {
        return client.searchApplicationsByEmail(candidateEmails);
    }

    /** The TECHED row for one application, or empty when it has no email or no TechEd decision yet. */
    public Optional<InterviewRow> toRow(ZohoApplication app) {
        if (app.email() == null) return Optional.empty();
        RowOutcome outcome = ResultMapper.mapTechEdDecision(app.applicationStatus()).orElse(null);
        if (outcome == null) return Optional.empty(); // e.g. "Scheduled" — treated as not happened yet

        String candidateEmail = app.email().trim().toLowerCase(Locale.ROOT);
        String assignedPanelist = techEdAssignment.get(candidateEmail);
        boolean unassigned = assignedPanelist == null;

        return Optional.of(new InterviewRow(
                unassigned ? UNASSIGNED_TECHED_PANELIST : assignedPanelist,
                candidateEmail,
                "",
                candidateSkill.getOrDefault(candidateEmail, ""),
                Round.TECHED,
                outcome,
                app.statusUpdatedTime() == null ? null : app.statusUpdatedTime().toLocalDate(),
                "TechEd",
                "",
                unassigned,
                ResultStatusLabeler.techEdLabel(app.applicationStatus())));
    }
}
