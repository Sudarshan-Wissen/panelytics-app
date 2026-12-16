# Panelytics — Application & Technical Design Document

**Branch:** `feature-grid-ui-changes`
**Prepared:** 24 Sep 2026 · **Updated:** 7 Oct 2026
**Companion:** `docs/FUNCTIONAL_SPEC.md`, `docs/PRD_PANEL_ANALYTICS.md`
**Doc type:** Reflects the repository as read. Sections marked "Agreed change"
were implemented on 7 Oct 2026 (`docs/IMPLEMENTATION_PLAN.md`) except API-mode
ingestion; `docs/FUNCTIONAL_SPEC.md` defines the behaviour

See also `docs/ARCHITECTURE_DIAGRAMS.md` for the high-level and low-level
diagrams that accompany this document. `docs/FUNCTIONAL_SPEC.md` is the source
of truth for business rules; where this document describes different
behaviour, it is describing the current build.

---

## 1. System overview

Panelytics is a two-tier application: a Java 21 / Spring Boot 3 backend that
owns all business logic and data access, and a React 19 / TypeScript / Vite
frontend that renders the analytics dashboard against it. There is no shared
build; each side is a standalone project entered separately.

The backend is organized around one architectural principle carried over
from the production plan: a framework-free `domain/` package holds every
rule that decides whether a candidate was selected, rejected, or pending, and
how those results roll up into hit ratios. Everything else (ingestion,
persistence, the service layer, REST controllers) is a thin shell around
that core, so the rules can be tested in isolation and reused unchanged by
future consumers such as a report generator.

### Current data flow

```
Excel upload (.xlsx)
  -> ExcelUploadAdapter (Apache POI)
  -> ExcelUploadStore (in-memory, session-scoped, replaces on new upload)
  -> StatsService (reads the store when populated, else falls back to the database)
  -> StatsController  ->  GET /api/stats, GET /api/stats/rows
  -> React frontend (DashboardPage + ResultsGrid)
```

The "Live API Mode" control in the UI does not currently participate in this
flow; it is a presentational preview of the Phase 4 target state (see §11).

### Target data flow (Phase 4 and beyond, not yet built)

```
Excel upload (session preview)                    \
Interview Ninja weekly report, emailed to the      \
  Panelytics mailbox (R1/R2, Excel attachment)  ---}  DataSourceAdapter  ->  Domain core  ->  PostgreSQL
Zoho Recruit API (TechEd)                          /                                            |
Director API (panelist -> current director)       /                         Report engine -> Microsoft Graph sendMail
```

R1/R2 data does not come from an Interview Ninja API. Interview Ninja emails
a weekly Excel report to a distribution list; a dedicated Panelytics mailbox
is on that list. The email adapter reads each new message, parses the
attachment with the same column rules as `ExcelUploadAdapter`, and **appends**
the rows, skipping any already stored (same candidate, interviewer, round and
interview date). How the mailbox is accessed (for example Microsoft Graph or
IMAP) is still open with IT and Security.

Full detail and reasoning for this target shape is in
`panelytics_production_architecture_plan.md`, §2.

## 2. Repository layout

```
panelytics-app/
├── backend/     Java 21 + Spring Boot 3, Maven build
├── frontend/    React 19 + TypeScript, Vite build
├── smoke/       Dependency-free smoke test for the backend domain layer
├── vanilla/     Standalone HTML/CSS/JS prototype (not wired to backend/frontend)
├── docs/        This document set
└── data/        Sample dataset extracted from sample workbooks, for reference
```

There is no root build file tying `backend/` and `frontend/` together; they
are two independent projects. `panel_hit_ratio_tool.html` at the repo root is
the earlier single-file prototype this whole rebuild is porting logic from;
it is reference-only and not imported by either project.

## 3. Backend architecture

`backend/src/main/java/com/wissen/panelytics/`, package by layer:

| Package | Responsibility | Status |
|---|---|---|
| `domain/`, `domain/model/` | Round detection, result mapping, candidate-profile building, final-outcome resolution, aggregation, verdict-adjacent helpers (identity, skill display names, next-gate resolution). Zero dependencies outside the JDK. | ✅ Tested (JUnit + standalone smoke test) |
| `ingestion/` | `DataSourceAdapter` interface. `ExcelUploadAdapter` (Apache POI) reads R1/R2 and takes TechEd from the TechEd sheet or, when built with a Zoho client, from `ZohoAdapter`, which maps Zoho Recruit applications to TechEd rows. `ingestion/zoho/` holds the Zoho client: `ZohoRecruitClient` (Applications search over Spring WebClient, 50 emails per request, up to 5 requests in parallel, `more_records` paging, 401 refresh-and-retry, 429 back-off), `ZohoTokenProvider` (cached OAuth refresh-token grant) and `ZohoProperties`; `config/ZohoConfig` wires them. `InterviewNinjaAdapter` is still a Phase 4 stub that throws `UnsupportedOperationException`. | ✅ Tested (JUnit; Zoho mocked with OkHttp `MockWebServer`) |
| `persistence/` | JPA entities (`InterviewEntity`, `PanelistEntity`, `DirectorEntity`, `UploadBatchEntity`) and Spring Data repositories. Deliberately denormalized (panelist/skill/round stored as plain strings) to match the Excel source shape. | 🟡 Written, not yet Maven-verified |
| `service/StatsService.java` | The single seam between persistence and the domain core; reads `ExcelUploadStore` first, falls back to the database. `PeriodResolver` computes YTD/QTD/YTY boundaries. | 🟡 Written, not yet Maven-verified |
| `service/ExcelUploadStore.java` | In-memory singleton holding the most recently uploaded workbook's parsed rows. Never written to the database; a new upload replaces it outright. | 🟡 Written, not yet Maven-verified |
| `api/` | `StatsController` (funnel table, Group By, row drill-down), `PendingController`, `RecruiterController` (Recruiters tab), `UploadController`, `DirectorController`, plus `api/dto/*` response records. | 🟡 Written, not yet Maven-verified |
| Recruiter analysis | `domain/RecruiterStatsAggregator` (framework-free: each candidate credited to the recruiter on their earliest R1 — the export's `Not Scheduled` counting as none — outcomes through the unchanged `CandidateProfileBuilder`/`FinalOutcomeResolver`, and every TechEd Final Status wording funnelled into five groups), `service/RecruiterStatsService` (same source and period filter as `StatsService`), `api/RecruiterController`. Panel code paths are untouched; `PanelStatsRegressionTest` pins the panel output for the sample workbook. See `docs/PRD_RECRUITER_ANALYSIS.md`. | ✅ Tested (JUnit) |

> **Why this split matters.** Everything under `domain/` was compiled and run
> with plain `javac`/`java` in the environment this was built in (no route to
> Maven Central was available), via a 22-assertion smoke test in
> `smoke/SmokeTest.java`. Everything above it is written and reviewed but has
> never been compiled with Maven. See §9 before treating anything outside
> `domain/` as verified.

## 4. Domain logic detail

### 4.1 Candidate outcome resolution

`FinalOutcomeResolver` is a direct, deliberate port of the original tool's
`decideCandidateOutcome()`, with one intentional behavior change: a candidate
who passed R1 with no R2/TechEd data yet now resolves to **PENDING** rather
than silently reading as a reject. Every other branch (an actual R1/R2 fail,
or a settings-driven "not used" branch where terminal data exists but the
current toggles don't honor it) keeps its original terminal classification.
One adjacent edge case, TechEd data existing but the "use TechEd" setting
toggled off with no R2 data either, was deliberately left matching the
original behavior and flagged in-code as a product decision to revisit, not
fixed opportunistically.

**Agreed change** (`FUNCTIONAL_SPEC.md`, Final outcome): the R2 fallback
becomes off by default; a TechEd decision is always final when it exists,
even with no R2 data (this resolves the edge case above); and an R2 pass with
no TechEd decision yet resolves to **PENDING** instead of the current
"R2 Select (not used)" REJECTED. The `techEdSelect` toggle goes away.

### 4.2 Aggregation and grouping

`StatsAggregator` generalizes the original panelist-plus-skill-plus-round-only
grouping into an arbitrary set of `GroupDimension` values (`PANELIST`,
`SKILL`, `ROUND`, `DIRECTOR`), so Group By Director and Group By Skill share
the same weighted-hit-ratio math instead of separate implementations.
Weighted aggregation formula: `sum(HitRatio × Interviews) / sum(Interviews)`,
applied consistently whether the frontend groups by panelist, skill, round,
or director.

**Agreed change:** the benchmark becomes **PRMedian**, the median Pass Rate
of panelists within each round (R1, R2, TechEd) for the period, leaving out
panelists with fewer than 5 interviews in that round. Because it needs
per-panelist, per-round Pass Rates regardless of the active Group By, it is
best computed server-side from the same row set (a pure function in
`domain/`), returned alongside the stats, rather than derived from whatever
rows the grid happens to show. Each Group By view also changes shape: Skill
adds distinct-panel counts and Interviews per Panel, Round groups by round
then skill, and Director lists panels per skill with a panelist-level
expansion. See `FUNCTIONAL_SPEC.md`, Dashboard behaviour.

### 4.3 Row-level drill-down

Three supporting classes turn an aggregated row back into its underlying
interviews for the results-grid drill-down (this is the piece
`VERDICT_TABLE_SPEC.md` §2 originally flagged as unbuilt, now shipped):

- **`PanelistIdentityResolver`** splits the raw "Interviewer" email into a
  display name and an email (for example `rahul.mishra@wissen.com` to "Rahul
  Mishra"), stripping disambiguating digit suffixes and title-casing each
  part. Non-email values (for example an "Unassigned TechEd panelist"
  placeholder) pass through unchanged as a plain name.
- **`NextGateResolver`** computes, per interview, whether the candidate
  cleared the next gate: R1 rolls to R2's outcome, R2 rolls to TechEd's
  outcome, TechEd rolls to the resolved final decision. A candidate rejected
  at the current round has no next gate at all (`NA`), distinct from a next
  gate that simply hasn't happened yet (`PENDING`).
- **`ResultStatusLabeler`** exposes the fine-grained raw status behind a
  coarse PASS/FAIL outcome (for example distinguishing `HIRE` from
  `MUST_HIRE`, or `REJECT` from `KNOWLEDGE_GAP`) for the round-breakdown
  DTOs, kept separate from the already-tested `ResultMapper` so that class's
  matching logic stays untouched.

### 4.4 Verdict scoring (frontend-computed today)

The composite verdict described in the PRD is currently computed in
`ResultsGrid.tsx` on the frontend, not in the domain layer. It is a pure
function of an `AggregatedRowResponse` and the current benchmark, so moving
it server-side later (as a `domain/VerdictScorer.java`, following
`VERDICT_TABLE_SPEC.md` §6's recommendation) would be needed only once a
non-React consumer, such as the future PDF/email report, must show the same
number.

**Agreed change:** weights (40/25/25/10), bands and the 5-interview Low sample
gate stay. Calibration becomes `max(0, 100 − |Deviation| / PRMedian × 100)`
using the row's interview-weighted deviation from the per-round PRMedians, and
Downstream counts the next gate round by round (R1 pass → passed R2, R2 pass
→ passed TechEd, TechEd pass → Selected) so it no longer equals Hit Ratio on
rows that span rounds. Because PRMedian and per-round counts are needed,
moving the scorer into `domain/` becomes the simpler option.

### 4.5 Custom ratio formulas

`frontend/src/utils/customRatio.ts` ports the original tool's
user-defined-formula engine (`evaluateFormula`, `validateFormula`) letting a
user define an extra column referencing named variables such as
`Interviews`, `Passes`, `HitRatio`, `SelectionRate`, and `SRMean`
(**agreed change:** `SelectionRate` and `SRMean` are replaced by `PRMedian`
and `Deviation`, and `Fails` is renamed `Rejects`). It is session-only today; the architecture plan calls for persisting custom
formulas per user once accounts exist (Phase 5).

## 5. Frontend architecture

React 19 + TypeScript + Vite, React Router 7, on branch
`feature-grid-ui-changes`.

```
src/
├── routes/index.tsx           / (HomePage) and /dashboard (DashboardPage), inside Navbar
├── pages/
│   ├── HomePage.tsx           renders Hero from features/landing
│   ├── DashboardPage.tsx      ingestion controls, KPI strip, Group By / period filters
│   ├── ResultsGrid.tsx        the ag-Grid table: sort, search, pagination, row expansion,
│                              verdict popover, custom-column support
│   ├── PendingTable.tsx       the Pending tab
│   ├── RecruiterGrid.tsx      the Recruiters tab grid (reuses ResultsGrid's theme and styles)
│   └── RecruiterKpiCards.tsx  the KPI strip while the Recruiters tab is open
├── features/landing/          Hero, HeroVisual, RatioGuideModal
├── features/navigation/       Navbar, ThemeToggle
├── providers/theme-provider.tsx   light/dark theme, persisted to localStorage
├── components/ui/button.tsx   shared primitive
├── api/client.ts, api/types.ts    fetch layer; types.ts mirrors the backend DTOs field-for-field
└── utils/customRatio.ts, utils/dashboardShared.ts   formula engine, shared Group By/period vocabulary
```

### ResultsGrid, the largest single component

Built on `ag-grid-react` (replacing an earlier hand-built HTML table).
Notable implementation choices worth knowing before extending it:

- Row expansion is implemented with ag-Grid's full-width-row pattern rather
  than a native detail-row feature, since the Community tier used here has no
  built-in expandable panel: an expanded panelist row injects a synthetic
  full-width grid row rendering the round breakdown and, once fetched, the
  interview-level detail list.
- Search filters client-side across every field a row could plausibly be
  searched by (panelist, skill, director), independent of the active Group
  By, so the same search box works across all four grouping modes.
- The benchmark (`srMean`) is computed once per render over the full current
  view, not just the search-filtered subset, so narrowing the search does
  not itself change every row's deviation number. **Agreed change:** replaced
  by per-round PRMedian; search must still not change it.
- Sorting, pagination (client-side), and the verdict popover positioning
  (computed from the clicked cell's `DOMRect`) are all local component
  state; there is no external state management library in use anywhere in
  the frontend.

### Styling system

CSS Modules colocated with each component, built on design tokens in
`src/styles/tokens.css` (Wissen Navy `#1A2D58`, Orange `#FF7E3E`), following
Shadcn naming (`--background`, `--foreground`, `--card`, `--primary`,
`--muted`/`--muted-foreground`, `--destructive`) plus
`--good`/`--watch`/`--poor`/`--neutral` triples, each with a `-bg` and
`-border` twin, and a full `[data-theme="dark"]` override block. `recharts`
and `ag-grid-react` are both dependencies; only `ag-grid-react` is currently
imported anywhere in `src/`.

## 6. Data model

### Today (Excel-upload path, what's actually populated)

Parsed rows live only in `ExcelUploadStore`, an in-memory singleton, for the
lifetime of the process. Nothing is written to the database on upload.

### Database schema (defined, awaiting real ingestion to populate it)

| Entity | Notes |
|---|---|
| `interviews` | Denormalized: panelist, skill, and round stored as plain strings rather than foreign keys, matching how the Excel source actually looks. |
| `panelists` | Flat "current director" field rather than a history table; a v1 simplification noted in the architecture plan. |
| `directors` | Simple lookup table, admin-managed (CSV import or a form) until a live Zoho feed for org mapping exists. |
| `upload_batches` | Audit trail: filename, uploader, row count, status, per upload. |

Flyway migration `V1__init.sql` defines this schema against an in-memory H2
database for local dev; nothing persists across restarts until
`application.yml` is pointed at a real PostgreSQL instance, which has not
happened in this repository yet.

**Agreed change for API mode:** weekly-report rows are appended to
`interviews` with a uniqueness rule on (candidate, interviewer, round,
interview date), and each processed email is logged (email date, file name,
rows added, rows skipped), which `upload_batches` can be extended to hold.
Director mapping comes from the director API as the panelist's current
director only; until that API exists every panelist is "Unassigned".

The full target model (adding `candidates`, versioned
`panelist_director_mapping`, `distribution_lists`, `report_runs`, and
persisted `custom_formulas`) is specified in
`panelytics_production_architecture_plan.md`, §4, for Phase 3 and beyond.

## 7. API reference

| Method and path | Purpose |
|---|---|
| `POST /api/uploads` | Upload the two-sheet R1/R2 + TechEd workbook. `multipart/form-data`: `file`, `r1r2Sheet`, `techEdSheet` (optional), `techedFromZoho` (optional, default `false`; `true` looks every R1/R2 candidate up in Zoho Recruit and ignores the TechEd sheet). Session-based; replaces any previous upload. |
| `GET /api/stats` | The funnel table / Group By / YTD-QTD-YTY view. Params: `groupBy` (comma-separated `PANELIST,SKILL,ROUND,DIRECTOR`), `period` (`YTD`, `QTD`, or `YTY`, overrides `from`/`to`), `from`/`to` (ISO dates), `includePending`, and the Final-select toggles `techEdSelect`/`r2Fallback`/`finalStatusJoined`. |
| `GET /api/stats/rows` | Row-expansion drill-down: the individual interviews behind one aggregated row. Takes the row's `email` as `panelist`, its `interviewSets` values as repeatable `interviewSet` params, and its `round`, so the returned list reconciles exactly with the row it came from. |
| `GET /api/pending` | Candidates with no terminal outcome yet. |
| `GET /api/recruiters/stats` | The Recruiters tab: one row per recruiter for the period. Same period and final-select params as `/api/stats`. |
| `GET /api/recruiters/candidates` | The candidates behind one recruiter row. Requires `recruiter`. |
| `GET` / `POST /api/directors`, `/api/directors/mapping` | Backing for the Panel-to-Director mapping admin screen (frontend side is still a stub). |

`frontend/src/api/types.ts` mirrors these response shapes field-for-field and
must be updated in lockstep with any DTO change on the backend.

**Agreed API changes** (`FUNCTIONAL_SPEC.md`): `r2Fallback` defaults to
`false` and `techEdSelect` is removed; the dashboard sends
`includePending=false` unless the user turns the toggle on; the response
carries the per-round PRMedian values and per-round deviations; time periods
become Last 30 Days, Month, calendar Quarter and Custom range (`from`/`to`
already cover these); Group By Round returns round rows with skill sub-rows;
and the Pending tab reads `GET /api/pending` with days waiting added.

## 8. Technology stack

| Layer | In use today | Target (later phases) |
|---|---|---|
| Frontend | React 19, TypeScript, Vite, React Router 7 | Same, plus Recharts trend views (Phase 3) |
| Backend | Java 21, Spring Boot 3.3, Maven | Same (modular monolith, not microservices) |
| Database | H2 in-memory (dev only, resets on restart) | PostgreSQL (Azure Database for PostgreSQL, or on-prem) |
| ORM / migrations | Spring Data JPA (Hibernate) + Flyway | Same |
| File ingestion | Apache POI (Excel upload); Spring WebClient (`spring-boot-starter-webflux`) for the Zoho Recruit API | Same POI for report generation; plus the Interview Ninja email-report reader |
| Auth | None | Azure AD (Entra ID) via Spring Security OAuth2/OIDC |
| Scheduler / email | None | Spring `@Scheduled` plus Microsoft Graph `sendMail` |
| Hosting | Local only | Azure App Service (API) + Azure Static Web Apps (frontend) |
| Testing | JUnit 5 for the domain core; no frontend test runner configured | Add Mockito for services, Playwright/Cypress for frontend end-to-end |

## 9. Build and verification status

> **Read before trusting anything above `domain/`.** The backend was built
> in an environment with no route to Maven Central (a direct request to
> `repo.maven.apache.org` returned 403). Only the dependency-free `domain/`
> package was actually compiled and run there, via plain `javac`/`java`,
> exercised by a 22-assertion smoke test in `smoke/SmokeTest.java` (all
> passing) and an equivalent JUnit 5 suite. Everything else in the backend —
> ingestion (Apache POI), persistence (Spring Data JPA), the service layer,
> and the REST controllers — is written and reviewed but has never been
> compiled with Maven. Run `cd backend && mvn clean test` with real internet
> access before trusting anything above `domain/`; a failure there is most
> likely a missing import, an annotation typo, or a POI API mismatch, not a
> business-logic bug, since the domain rules were already verified
> independently.

The frontend has no such gap: `npm install` completes with 0 vulnerabilities,
and `npm run build` (`tsc -b && vite build`) completes cleanly. The current
build has been exercised manually against the real backend's `/api/stats`
and `/api/stats/rows` endpoints via the Excel-upload path on this branch. No
automated frontend test suite exists (no Vitest or Jest configured).

## 10. Running it locally

**Backend**

```bash
cd backend
mvn spring-boot:run   # starts on http://localhost:8080, H2 in-memory DB, Flyway runs V1__init.sql automatically
mvn test                              # full test suite
mvn test -Dtest=RoundDetectorTest     # single test class
mvn test -Dtest=RoundDetectorTest#methodName   # single test method
```

**Frontend**

```bash
cd frontend
npm install
npm run dev      # http://localhost:5173, expects the backend at http://localhost:8080
npm run build    # tsc -b && vite build
npm run lint      # oxlint
```

**Zoho credentials** (needed only for "Fetch TechEd from Zoho"): set the
`ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET` and `ZOHO_REFRESH_TOKEN` environment
variables before starting the backend. Never put the values in
`application.yml`. Without them the app starts normally and a Zoho upload
fails with "Zoho credentials are not configured".

Override the backend URL with a `.env.local` containing
`VITE_API_BASE=http://your-backend-host:8080`; there is no fixture-data
fallback on this branch, so a backend that isn't running surfaces as a real
`ApiError` in the UI.

## 11. Known gaps and technical debt

- **"Live API Mode" is UI-only.** `DashboardPage.tsx`'s API/Excel toggle and
  its "Simulate API Error" control change local component state and copy
  only; Live API Mode makes no request to Interview Ninja or Zoho. (Zoho is
  called only by Excel Upload's "Fetch TechEd from Zoho" option.) Worth a visible "preview" label in the UI itself so it is not
  mistaken for a working integration during a demo.
- **Backend not Maven-verified.** See §9. First concrete next step for this
  repository.
- **Benchmark is a mean, not a median**, and over Selection Rate rather than
  Pass Rate. Settled in `FUNCTIONAL_SPEC.md`: it becomes PRMedian, a true
  median Pass Rate per round. Not yet built.
- **Verdict weights are unvalidated** against real historical outcomes;
  treat the composite score as a starting proposal, not a calibrated model.
- **Director mapping** will come from a director API whose details are
  awaited; until then Group By Director shows every panelist as
  "Unassigned", by decision. The existing `/api/directors` admin endpoints are
  not part of the agreed design.
- **No authentication anywhere** in the current stack; every endpoint is
  open to anyone who can reach the backend.
- **Excel upload has no persistence**; a backend restart or a fresh upload
  discards the previous dataset outright. This is by design for the current
  phase, not an oversight, but it does mean YTD/QTD/YTY comparisons are only
  as good as whatever single workbook is currently loaded.

## 12. References

- `docs/FUNCTIONAL_SPEC.md`: source of truth for business rules and the
  "Changes to build" list.
- `panelytics_production_architecture_plan.md`: full phased architecture and
  delivery plan this document tracks.
- `VERDICT_TABLE_SPEC.md`: earlier design spec for the results table; its
  product decisions are superseded by `docs/FUNCTIONAL_SPEC.md`.
- `backend/README.md`, `frontend/README.md`: per-project build and
  verification notes.
- `CLAUDE.md`: repository map and working conventions for this codebase.
- Companion document: `docs/PRD_PANEL_ANALYTICS.md` (problem statement, personas, feature
  scope, roadmap, open product decisions).
