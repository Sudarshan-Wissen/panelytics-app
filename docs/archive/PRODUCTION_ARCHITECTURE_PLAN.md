# Panelytics — Production Architecture & Delivery Plan

> **Archived (23 Dec 2026).** Historical record; it does not describe the current product. See [README.md](README.md) for what replaced it.

Prepared as an implementation plan for the five enhancements requested: live R1/R2 and TechEd ingestion (API-ready, Excel for now), Group By Director/Skill, monthly report + DL email + on-demand download, YTD/QTD/YTY, and a Pending-interviews view with an include/exclude toggle.

## 0. Assumptions — correct me if wrong

- **Wissen is a Microsoft/Azure shop.** `PANELYTICS_CONTEXT.md` already earmarked Microsoft Graph for the TechEd/Outlook automation path. Everything below leans on Azure AD + Microsoft Graph + Azure hosting for that reason. If that's wrong, the architecture doesn't change, only the managed-service names do (Azure Database for PostgreSQL → RDS/Cloud SQL, Graph sendMail → SES/SendGrid, Azure AD → Cognito/Auth0).
- **This now stores candidate personal data (names, emails) in a database with scheduled email delivery.** That's a data-governance conversation with IT/Security before go-live, not just an engineering one — flagging this once, up front, so it isn't a surprise at launch.
- **Director mapping** will start as a small admin-managed table inside Panelytics (CSV import or a simple form), not a live Zoho feed, since that API isn't available yet either.

## 1. The one architectural call that drives everything else

The current app is a single static HTML file that does everything in the browser, on one uploaded file, with zero persistence by design (`PANELYTICS_CONTEXT.md` §6 calls this out deliberately — no backend, no browser storage, re-upload resets state). That was the right call for "upload a CSV, scan panelist stats." It cannot support what's being asked now:

- A **monthly scheduled email** needs something running when nobody has the tab open.
- **YTD/QTD/YTY** needs data from months ago to still exist when today's file is uploaded.
- **Live API ingestion** from Interview Ninja and Zoho needs a place to hold API credentials that isn't browser JavaScript (anyone can open dev tools and read a client-side secret).
- **Director mapping and DL configuration** need to persist and be editable without a code change.

All four require the same missing piece: **a backend service with a database.** This is the real scope of "production ready" here — not a UI polish pass, but adding a server tier underneath a tool that currently has none. Everything in this plan is organized around introducing that tier with the least possible disruption to the domain logic you've already gotten right.

The good news: the domain logic itself (`cleanRow`, `extractRound`, `extractSkill`, `buildCandidateProfiles`, `decideCandidateOutcome`, `aggregate`) is already well-specified. It's currently JavaScript; the backend below is Java, so this is a translation rather than a lift-and-shift, but the *rules* carry over exactly — same enums, same precedence, same edge cases. That thinking isn't wasted, only the syntax changes.

## 2. Target architecture

```mermaid
flowchart LR
    subgraph Sources
        EX[Excel/CSV upload]
        IN[Interview Ninja API\n(later)]
        ZH[Zoho Recruit API\n(later)]
    end
    subgraph Backend[Panelytics API — Java / Spring Boot]
        ADAPT[Data Source Adapters\n(one interface, swappable impl)]
        DOMAIN[Domain Core\n(ported cleaning + aggregation logic)]
        SCHED[Scheduler\n(monthly report job)]
        REPORT[Report Engine\n(PDF + Excel)]
        AUTH[Auth / RBAC]
    end
    DB[(PostgreSQL\ninterviews, candidates,\npanelists, directors, reports)]
    BLOB[(Blob Storage\nraw uploads, generated reports)]
    GRAPH[Microsoft Graph\nsendMail]
    FE[Panelytics Web App\nReact + TS]

    EX --> ADAPT
    IN -.future.-> ADAPT
    ZH -.future.-> ADAPT
    ADAPT --> DOMAIN --> DB
    DOMAIN --> BLOB
    SCHED --> REPORT --> DB
    REPORT --> GRAPH
    FE <--> Backend
    Backend <--> DB
```

Three things worth calling out about this shape:

1. **Adapter pattern for ingestion.** `ADAPT` is one interface — `fetchR1R2(dateRange)`, `fetchTechEd(dateRange)` — with exactly one implementation today (`ExcelUploadAdapter`, parsing the same two-sheet format you already support). When Interview Ninja and Zoho access lands, they become two more implementations behind the same interface. Nothing downstream (aggregation, reporting, the UI) needs to know or care which source fed it. This is the direct answer to "have it based on Excel only but this will be an enhancement" — the enhancement is a plug-in, not a rewrite.
2. **Domain core is a separate, tested module**, not scattered through route handlers. It's what `aggregate()` and `decideCandidateOutcome()` become — same rules, now unit-testable, and reusable by both the live UI queries and the report generator so they can never drift apart.
3. **The report engine and the on-demand download button are the same code path.** The scheduled job and the "download last month" button both call `generateReport(periodStart, periodEnd)`. This avoids the classic bug where the emailed report and the on-screen numbers quietly disagree.

## 3. Tech stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | React + TypeScript + Vite | The single-file constraint (`design.md`, `PANELYTICS_CONTEXT.md`) was right-sized for a static tool; it isn't for one with grouping modes, date-range pickers, an admin settings area, and a reports tab. Design tokens from `design.md` carry over directly as CSS variables — the visual system doesn't change, only how it's assembled. |
| Charts | Recharts (or Observable Plot) | For the YTD/QTD/YTY trend views and hit-ratio-by-director/skill bars. |
| Backend | Java 21 + Spring Boot 3 | Modular monolith — packages for ingestion, domain/aggregation, reporting, scheduling, admin, auth. Not microservices: one small team, moderate data volume, no reason to pay that operational tax. Spring's layering (controller/service/repository) maps directly onto the adapter pattern below, and it's the safer default if Wissen's platform/ops team already runs Java services. |
| Database | PostgreSQL (Azure Database for PostgreSQL, or on-prem if IT prefers) | Relational fit is exact here — candidates, panelists, directors, interviews are all entities with real foreign keys. Also the natural engine for the GROUP BY (director, skill, period) queries this whole feature set is built on. |
| ORM / migrations | Spring Data JPA (Hibernate) + Flyway | Type-safe repositories, versioned SQL migrations checked into source control rather than hand-run schema changes. |
| File storage | Azure Blob Storage | Raw uploaded workbooks (audit trail) and generated report files (PDF/Excel archive). |
| Auth | Azure AD (Entra ID) via Spring Security OAuth2/OIDC | This now shows individual panelist performance data to management and needs real access control, not an open link. Reuses Wissen's existing identity provider — no new user database to maintain. |
| Scheduler | Spring `@Scheduled` to start; Quartz (clustered, persistent job store) once this matters in production | `@Scheduled` is fine for "run monthly" on a single instance. Move to Quartz when you need retries, failure alerting, and a history of runs rather than a fire-and-forget timer — important once more than one backend instance is running. |
| Email | Microsoft Graph `sendMail` (via the Microsoft Graph Java SDK) | Same Azure AD app registration already scoped for the TechEd/Outlook automation idea in your own docs — one integration, two uses. SMTP fallback (Spring's `JavaMailSender`) if Graph approval is slow. |
| Report rendering | Apache POI (Excel read *and* write — one library for ingestion and the report attachment) + OpenHTMLtoPDF or iText (HTML → PDF, reusing the existing design system as the report template) | Hiring managers will want both a readable summary and the underlying rows. |
| Hosting | Azure App Service (API, as a Spring Boot fat JAR) + Azure Static Web Apps (frontend) | Straightforward, low-ops, fits an internal tool. |
| Observability | Application Insights (Java agent) + SLF4J/Logback structured logging | You need to know if the monthly email silently failed before someone asks why they didn't get it. |
| CI/CD | GitHub Actions (or Azure DevOps if that's the house standard) | Maven build + test on every PR, dev/staging/prod environments, Flyway migrations run as a pipeline step. |
| Testing | JUnit 5 + Mockito for the domain core and services, Playwright (or Cypress) for frontend E2E | The domain logic currently has zero automated tests — only the manual pre-ship checklist in `PANELYTICS_CONTEXT.md` §7. That checklist doesn't scale to "recompute hit ratios by director, quarter, and skill." This is the point where it needs real unit tests, especially around `decideCandidateOutcome`. |

## 4. Data model (core entities)

- **candidates** — email (unique key, lowercased per existing convention), name
- **panelists** — email, name, `director_id`, active flag
- **directors** — id, name
- **skills** — normalized lookup, derived the same way `extractSkill()` does today
- **interviews** — candidate, panelist, round (R1/R2/TECHED), raw set name, skill, raw result, resolved outcome, interview date, **source** (`excel_upload` / `interview_ninja` / `zoho`), `upload_batch_id`
- **upload_batches** — filename, uploaded_by, uploaded_at, row_count, status — an audit trail, which matters once this data is influencing decisions about a specific panelist's training or removal
- **panelist_director_mapping** — versioned (`effective_from`/`effective_to`), not just a flat current-state column. Directors change over time; if you backfill history for YTY comparisons later, "who this panelist reported to a year ago" and "who they report to now" can legitimately differ. Worth doing this right from day one rather than retrofitting it.
- **distribution_lists** — name, emails, active
- **report_runs** — period type, period start/end, generated_at, recipients, status, file location — this is also what powers "download a report for a past month" (list closed periods, regenerate or fetch the archived file)
- **custom_formulas** — the existing custom-ratio-formula feature, now persisted per user instead of session-only (today it's lost on every re-upload, which is one of the "session-only" limitations your own docs already flag as deliberate-for-now)

## 5. Domain logic changes

**Generalize `aggregate()` into a real grouping dimension.** Today it groups strictly by Panelist+Skill+Round. Group By Director and Group By Skill need the same weighted-hit-ratio math (`Σ(HitRatio × Interviews) / Σ(Interviews)`) rolled up along different dimensions. Once data lives in Postgres, this becomes a `GROUP BY` clause with a dimension parameter rather than reimplemented JS — push the aggregation to the database, which is what it's for, instead of recomputing it in the browser on every filter change.

**Give `decideCandidateOutcome()` a real third state.** Right now a candidate with no resolved outcome yet quietly returns `selected: false` with a basis like `"No R2 or TechEd data available yet"` — which means an in-flight candidate is currently counted as a reject in the downstream-reject-rate math. That's worth fixing regardless of this feature request: it's mildly overstating how many candidates each panelist has "lost." The fix is a genuine tri-state result — **Selected / Rejected / Pending** — where Pending means "no terminal outcome yet, not yet a reject." That tri-state is exactly the data the new Pending view needs, and the checkbox becomes: *include Pending candidates in the denominator or exclude them entirely* (default: excluded, matching the app's existing philosophy of not showing a confident-looking number built on incomplete data — same spirit as the current "Low sample" badge and the "…" pending-render state).

**Date-range queries for YTD/QTD/YTY** fall out of persistence almost for free: `interview_date BETWEEN` queries against the same `interviews` table, with the period boundaries computed server-side (calendar quarter/year vs. fiscal, worth a two-minute conversation with Sunil/finance on which Wissen uses).

## 6. How the five asks map onto this

| Ask | What ships |
|---|---|
| R1/R2 from Interview Ninja, TechEd from Zoho, Excel for now | `ExcelUploadAdapter` now, same interface later gets `InterviewNinjaAdapter`/`ZohoAdapter`. Excel stays permanently as a manual backfill/override path, not just a bridge — useful when an API is down or for historical seeding. |
| Group By Director / Group By Skill | Panelist→Director table + generalized SQL-level aggregation with a dimension toggle in the UI. |
| Monthly report emailed to a DL, plus on-demand download for past months | One `generateReport()` code path used by both the cron job and a "Reports" tab; DL managed in an admin screen, not hardcoded. |
| YTD / QTD / YTY | Persisted, date-stamped interview rows + period-boundary query logic. |
| Pending interviews list + include/exclude checkbox | Tri-state outcome in `decideCandidateOutcome`, a dedicated Pending view, and a toggle that changes whether Pending counts in the ratio denominator. |

Two things from the earlier roadmap conversation are now just free byproducts rather than separate work: skill-level bench strength (Group By Skill gives you this directly) and trend-over-time (the persistence layer this all requires makes it a small addition later, not a redesign).

## 7. Phased delivery plan

**Phase 0 — Build the domain core in Java, with tests (low risk, do this first).** Translate `cleanRow`, `extractRound`, `extractSkill`, `buildCandidateProfiles`, `decideCandidateOutcome`, `aggregate` into plain Java classes with zero Spring/framework dependency, covered by JUnit tests, before wiring up any web layer. This is useful immediately (finally-tested business logic) and is the exact code the Spring Boot controllers in Phase 1 call — build it once, wire it in, don't revisit the rules.

**Phase 1 — Backend + database, Excel ingestion only.** Stand up the API, Postgres schema, and Blob storage. Move upload handling server-side: user uploads the same two-sheet Excel, backend parses it with the Phase 0 module and persists normalized rows. This is the inflection point — once this ships, the tool has memory for the first time. No new user-facing features yet; this phase is entirely about not losing data between sessions.

**Phase 2 — New analytics.** Director mapping admin screen, Group By Director/Skill in the UI, Pending view + toggle, YTD/QTD/YTY views.

**Phase 3 — Reporting & automation.** Report engine (PDF+Excel), DL admin screen, scheduled monthly job, on-demand "download past month" in a Reports tab, failure alerting if the scheduled send fails.

**Phase 4 — Live API integrations.** `InterviewNinjaAdapter` and `ZohoAdapter` once credentials exist, behind the same interface from Phase 1. Decide polling vs. webhook per API's capabilities at that time.

**Phase 5 — Production hardening.** Azure AD SSO + RBAC, observability/alerting, CI/CD, secrets in Key Vault, backup/DR for the database, and a real security/data-retention review given this now stores candidate personal data long-term.

## 8. Non-functional checklist before calling this "production ready"

- Secrets (Zoho/Interview Ninja keys, Graph app secret, DB connection string) in Key Vault, never in code or client JS.
- Role-based access — at minimum, an Admin role (manages director mapping, DL, formulas) and a Viewer role (reads dashboards/reports).
- Data retention policy for candidate personal data, agreed with whoever owns data protection at Wissen — how long interview/candidate records persist, and what happens on request for deletion.
- Automated tests around `decideCandidateOutcome` and the aggregation queries before this drives real training/reassignment decisions about panelists.
- Monitoring + alerting on the scheduled job specifically — a silently-failed monthly email is worse than no automation at all, because people stop checking manually once they think it's automated.
- IT/Security sign-off on hosting choice before any real candidate data lands in it.

## 9. Immediate next steps

1. Confirm the Azure/Microsoft assumption in §0 — if wrong, the stack table changes but not the architecture.
2. Start Phase 0 (domain core in Java + tests) — no infra decisions needed to begin this, and it's needed regardless of when the database and cloud hosting get finalized. A first working slice of this (domain core, Excel ingestion, REST API, React frontend) has been scaffolded — see `panelytics-backend/` and `panelytics-frontend/`.
3. Get Sunil's answer on Zoho API access (already in motion) and find the Interview Ninja equivalent contact, since Phase 4 timing depends on both.
4. Decide fiscal vs. calendar quarter/year definitions for QTD/YTD/YTY before building the period-boundary logic.
