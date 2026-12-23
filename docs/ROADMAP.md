# Panelytics — Roadmap

**Updated:** 23 Dec 2026 · **Audience:** product owner, engineering lead, stakeholders
**Replaces:** `panelytics_production_architecture_plan.md` (the original phased plan, now in
[archive/PRODUCTION_ARCHITECTURE_PLAN.md](archive/PRODUCTION_ARCHITECTURE_PLAN.md))

What is built, what comes next, and what each next step needs before it can start.
Product behaviour for anything built is in [FUNCTIONAL_SPEC.md](FUNCTIONAL_SPEC.md);
how it is built is in [TECHNICAL_DESIGN.md](TECHNICAL_DESIGN.md).

## Where things stand

| Phase | Scope | Status |
|---|---|---|
| 0 | Business rules ported to a tested, framework-free Java core | Done |
| 1 | Backend, REST API, Excel upload, database schema | Done. Upload is an in-memory preview by decision; the schema is ready but unused |
| 2 | Analytics: Group By Panelist/Skill/Round/Director, PRMedian, Panel Score, time periods, Pending tab, Recruiter Stats, custom columns, Ratio Guide | Done |
| 2.5 | Interim sign-in, self-registration, security headers, Docker image, CI | Done |
| 3 | Scheduled panel report emails (weekly or monthly, configurable) and on-demand report download | Not started. Design agreed (below) |
| 4 | API-mode ingestion stored in PostgreSQL: R1/R2 from the Interview Ninja weekly email, TechEd from Zoho, director mapping from the director API | Plug-in points built; waiting on the open decisions below |
| 5 | Entra ID single sign-on and roles, monitoring and alerting, deployment pipeline, data-retention review | Not started |

The order is deliberate: reports (3) can run on Excel-loaded data, and API mode (4)
depends on answers from other teams.

## Phase 3 — Scheduled report emails

**Goal.** Panel and director leads get the panel report in their inbox on a schedule
they choose, without opening the dashboard.

**Agreed design.**

- **One report builder**, used both by the schedule and by a "Download report" button,
  so an emailed report and the screen can never disagree. It calls the same services
  the dashboard does.
- **Configurable schedule**, weekly or monthly, set without a code change:

  ```yaml
  panelytics:
    reports:
      enabled: true
      frequency: WEEKLY          # WEEKLY or MONTHLY
      day: MONDAY                # day of week for WEEKLY, day of month (1-28) for MONTHLY
      time: "08:00"
      zone: Asia/Kolkata
      period: PREVIOUS           # report covers the previous week or month
      recipients: ${PANELYTICS_REPORT_RECIPIENTS:}   # or a distribution list from the database
      format: [PDF, XLSX]
  ```

- **Contents:** the Panel Stats table for the period (Pass Rate, Deviation, Hit Ratio,
  Panel Score with its inputs), the Recruiter Stats summary, and the Pending list.
- **Record every run** in the existing `report_runs` table (period, time, recipients,
  status, file), which also lists past reports for download.
- **Delivery** through Microsoft Graph `sendMail`, with SMTP as the fallback.
- **Alert on failure.** A silently failed email is worse than none, because people
  stop checking the dashboard.

**Needs before starting:** the recipient list and who owns it, Graph or SMTP access
from IT, and whether the report shows panelist names to every recipient.

## Phase 4 — API mode, stored in PostgreSQL

**Goal.** Data arrives on its own and is kept, so history builds up and the time
periods can reach back months.

| Source | Data | How it arrives | Plug-in point |
|---|---|---|---|
| Interview Ninja | R1/R2 | A weekly Excel report emailed to a Panelytics mailbox (there is no Interview Ninja API) | `ingestion/InterviewNinjaAdapter` |
| Zoho Recruit | TechEd | Zoho API, on a schedule | `ingestion/ZohoAdapter` (already working for uploads) |
| Director API | Panelist to current director | API, details awaited | `DirectorController`, `PanelistEntity` |

Rows are **appended**, skipping any interview already stored (same candidate,
interviewer, round and date), and each run is logged in `upload_batches`. The
dashboard reads stored data automatically when no preview upload is loaded.
Excel upload stays as a preview and a manual backfill.

**Switching the database to PostgreSQL** needs only the connection settings
(`SPRING_DATASOURCE_URL`, `_USERNAME`, `_PASSWORD`); see
[DEPLOYMENT.md](../DEPLOYMENT.md#database).

**Open decisions blocking phase 4** (also in [FUNCTIONAL_SPEC.md](FUNCTIONAL_SPEC.md)):

| # | Question | Owner |
|---|---|---|
| 1 | How does Panelytics read the Panelytics mailbox (Microsoft Graph or IMAP), and what is its address? | IT and Security |
| 2 | Director API endpoint, fields and authentication | Owner of director data |
| 3 | Weekly report format, arrival day, and who is alerted if it does not arrive | Interview Ninja team |
| 4 | Zoho credentials for a scheduled job, stored in Key Vault | IT and Zoho admin |

## Phase 5 — Production hardening

- Entra ID single sign-on replacing the interim `PANELYTICS_USERS` login, with an
  Admin role (recipients, settings) and a Viewer role; custom columns saved per user.
- Shared session and upload state (or sticky sessions) so more than one instance can run.
- Monitoring and alerting (Application Insights), with an alert on the report job.
- Deployment pipeline with environments; Flyway migrations as a pipeline step.
- Data-retention and deletion policy for candidate data, agreed with data protection,
  and IT/Security sign-off on hosting.

## Deferred product items

| Item | Why deferred | Reference |
|---|---|---|
| 90-day recruiter lock | Needs the stored history that API mode brings | [PRD_RECRUITER_ANALYSIS.md](PRD_RECRUITER_ANALYSIS.md) §5.4 |
| Trend charts over time | Needs stored history | — |
| Validating the Panel Score weights | Needs a period of real outcomes | [FUNCTIONAL_SPEC.md](FUNCTIONAL_SPEC.md), Panel Score |
| Recruiter name aliases | Waiting on a source of truth for recruiter names | [PRD_RECRUITER_ANALYSIS.md](PRD_RECRUITER_ANALYSIS.md) §12 |
