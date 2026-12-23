# Panelytics — Technical Design

**Updated:** 23 Dec 2026 · **Audience:** engineers who build, run or extend Panelytics
**Replaces:** `APPLICATION_DESIGN.md` and `ARCHITECTURE_DIAGRAMS.md` (merged here on 23 Dec 2026)

This document explains how Panelytics is built: its parts, how data moves through
them, the API, security, logging, and the points where API-mode ingestion,
PostgreSQL storage and scheduled report emails plug in. **Business rules are not
defined here.** [FUNCTIONAL_SPEC.md](FUNCTIONAL_SPEC.md) is the source of truth for
every rule and metric; this document says where each one lives in the code.

Start at the [master document](../README.md) for the full document map.

---

## 1. System overview

Panelytics is one deployable application with two halves:

- a **Java 21 / Spring Boot 3.3 backend** ([backend/](../backend/)) that owns every
  business rule, the data and the REST API; and
- a **React 19 / TypeScript / Vite frontend** ([frontend/](../frontend/)) that renders
  the dashboard and computes nothing except user-defined custom columns.

In production one Docker image serves both from the same origin
([Dockerfile](../Dockerfile), [DEPLOYMENT.md](../DEPLOYMENT.md)). In development
they run separately: Vite on port 5173 proxies `/api` to Spring Boot on 8080.

The backend is built around one rule: **the `domain/` package has no dependency
outside the JDK.** Every rule that decides whether a candidate was selected, how
a pass rate is benchmarked, what a panel scores and which recruiter a candidate
belongs to lives there as plain Java with its own unit tests. Ingestion,
persistence, services and controllers are thin layers around it, so the same
rules serve the dashboard today and the report emails later.

```mermaid
flowchart LR
  User["Signed-in user"]
  FE["Frontend<br/>React + TypeScript"]
  BE["Backend<br/>Spring Boot"]
  Mem["ExcelUploadStore<br/>in memory"]
  DB[("Database<br/>H2 today, PostgreSQL target")]
  Zoho["Zoho Recruit API<br/>TechEd, optional"]

  User -->|"browser"| FE
  FE <-->|"REST / JSON, session cookie"| BE
  BE --> Mem
  BE -.->|"fallback when no upload; API mode writes here"| DB
  BE -.->|"only when 'Fetch TechEd from Zoho' is ticked"| Zoho
```

## 2. Data flow

### 2.1 Today: Excel upload (working)

```
.xlsx upload  ->  UploadController  ->  ExcelUploadAdapter (Apache POI)
                                         |  R1/R2 sheet: RoundDetector, ResultMapper, SkillExtractor
                                         |  TechEd: the TechEd sheet, or ZohoAdapter when techedFromZoho=true
                                         v
                                   ExcelUploadStore (in memory, replaced by the next upload)
                                         |
         StatsService / RecruiterStatsService  (read the store; fall back to the database when it is empty)
                                         |
                       domain/ rules  ->  controllers  ->  JSON  ->  React dashboard
```

The upload is a **session preview, not a persistence path** (product decision):
nothing from an Excel upload is written to the database, a new upload replaces
the previous one for every user, and a restart clears it. At startup
`DefaultWorkbookLoader` can fill the store from a configured workbook so the
dashboard isn't empty (on in dev with the bundled sample).

### 2.2 Target: API mode (plug-in points built, sources awaited)

```mermaid
flowchart LR
  subgraph Sources["Sources"]
    MAIL["Interview Ninja weekly report email<br/>R1/R2 Excel attachment"]
    ZH["Zoho Recruit API<br/>TechEd"]
    DIR["Director API<br/>panelist to director"]
    EX["Excel upload<br/>preview, unchanged"]
  end
  subgraph Backend["Backend"]
    AD["DataSourceAdapter implementations"]
    DOM["domain/ rules"]
    SCH["Report scheduler<br/>weekly or monthly, configurable"]
    REP["Report builder"]
  end
  PG[("PostgreSQL")]
  MAILOUT["Email delivery<br/>Microsoft Graph or SMTP"]

  MAIL -.-> AD
  ZH -.-> AD
  DIR -.-> AD
  AD -.->|"append, skip duplicates"| PG
  EX --> DOM
  PG --> DOM
  SCH -.-> REP
  REP -.-> DOM
  REP -.-> MAILOUT
```

Solid arrows run today; dotted arrows are the planned path. What exists for each
plug-in point, and what switches it on, is in §8.

## 3. Repository layout

| Path | What it is |
|---|---|
| [backend/](../backend/) | Spring Boot application, Maven build ([pom.xml](../backend/pom.xml)) |
| [frontend/](../frontend/) | React application, Vite build ([package.json](../frontend/package.json)) |
| [docs/](.) | Specifications, PRDs, this design, the process guide and the roadmap |
| [data/](../data/) | The generator for the invented sample workbook, and CSV/JSON extracts of it |
| [demo/](../demo/) | Demo decks and their screenshots |
| [vanilla/](../vanilla/), [panel_hit_ratio_tool.html](../panel_hit_ratio_tool.html) | The original single-file prototypes this app was ported from. Reference only; not built |
| [Dockerfile](../Dockerfile), [docker-compose.yml](../docker-compose.yml), [render.yaml](../render.yaml) | Packaging and demo hosting |
| [.github/workflows/ci.yml](../.github/workflows/ci.yml) | CI: backend tests and frontend build on every push; deploys nothing |

`backend/` and `frontend/` are independent projects; there is no root build file.

## 4. Backend

Source root: `backend/src/main/java/com/wissen/panelytics/`.

| Package | Responsibility | Key classes |
|---|---|---|
| `domain/` | Every business rule. JDK only. | `RoundDetector`, `ResultMapper`, `SkillExtractor` (row parsing); `CandidateProfileBuilder`, `FinalOutcomeResolver` (candidate outcome); `StatsAggregator` (Group By rows); `PassRateBenchmark` (PRMedian and Deviation); `VerdictScorer` (Panel Score); `NextGateResolver`, `PanelistIdentityResolver`, `ResultStatusLabeler` (row expansion); `RecruiterStatsAggregator` (Recruiter Stats) |
| `domain/model/` | Immutable records and enums the rules pass around | `InterviewRow`, `CandidateProfile`, `AggregatedRow`, `Verdict`, `RecruiterRow`, `FinalSelectSettings`, `GroupDimension` |
| `ingestion/` | Turning a source into `InterviewRow`s | `DataSourceAdapter` (the plug-in interface), `ExcelUploadAdapter`, `ZohoAdapter`, `InterviewNinjaAdapter` (stub) |
| `ingestion/zoho/` | Zoho Recruit client | `ZohoRecruitClient` (batched, parallel Applications search), `ZohoTokenProvider` (cached OAuth refresh grant), `ZohoProperties`, `ZohoWebClientFactory` |
| `service/` | The seam between data and rules | `StatsService` (panel stats, Pending, drill-down), `RecruiterStatsService`, `ExcelUploadStore`, `DefaultWorkbookLoader`, `PeriodResolver`, `RegistrationService` |
| `persistence/` | JPA entities and Spring Data repositories | `InterviewEntity`, `PanelistEntity`, `DirectorEntity`, `UploadBatchEntity`, `RegisteredUserEntity` |
| `api/` | REST controllers and response DTOs | `StatsController`, `PendingController`, `RecruiterController`, `UploadController`, `AuthController`, `DirectorController`, `ApiExceptionHandler`; `api/dto/*` |
| `config/` | Spring wiring | `SecurityConfig`, `ConfiguredUsers`, `LoginAttemptLimiter`, `ZohoConfig`, `SpaWebConfig`, `SkillDisplayNameMapper`, `PasswordHashCli` |

### 4.1 Where each rule lives

| Rule (defined in [FUNCTIONAL_SPEC.md](FUNCTIONAL_SPEC.md)) | Class |
|---|---|
| Round from the interview set name | `domain/RoundDetector` |
| Result text to Pass / Fail | `domain/ResultMapper` |
| Final outcome: Selected / Rejected / Pending | `domain/FinalOutcomeResolver` |
| Base counts, Hit Ratio, Downstream Reject Rate, Group By | `domain/StatsAggregator` |
| PRMedian and Deviation | `domain/PassRateBenchmark` |
| Panel Score and its status | `domain/VerdictScorer` |
| Next gate in the row expansion | `domain/NextGateResolver` |
| Recruiter attribution, conversion, Interviews per Hire, Final Status groups | `domain/RecruiterStatsAggregator` |
| Time Period boundaries | `service/PeriodResolver` and the controllers' range handling |
| Rounding on the wire (1 decimal) | `api/dto/Rounding` |

Change a rule in its class, with its test, and then in the spec. Never re-derive a
metric in a controller or in the frontend.

### 4.2 Request path

```mermaid
sequenceDiagram
  participant UI as "DashboardPage / ResultsGrid"
  participant C as "api/client.ts"
  participant SC as "StatsController"
  participant SS as "StatsService"
  participant D as "domain/"

  UI->>C: fetchStats(groupBy, period, includePending)
  C->>SC: GET /api/stats (session cookie)
  SC->>SS: computeStats(range, dimensions, settings)
  SS->>SS: rows from ExcelUploadStore, else the database
  SS->>D: CandidateProfileBuilder, FinalOutcomeResolver
  SS->>D: StatsAggregator, PassRateBenchmark, VerdictScorer
  D-->>SS: AggregatedRow list
  SS-->>SC: rows
  SC-->>C: AggregatedRowResponse JSON
  C-->>UI: rows rendered by ag-Grid
```

Row expansion (`GET /api/stats/rows`) follows the same path and adds
`NextGateResolver` per interview. A candidate rejected in the current round has no
next gate (`NA`), which the UI shows as a dash.

## 5. Frontend

Source root: `frontend/src/`.

| Path | Responsibility |
|---|---|
| [routes/index.tsx](../frontend/src/routes/index.tsx) | Routes: `/login`, `/register` (public); `/` and `/dashboard` behind `RequireAuth`, under the shared `Navbar` |
| [providers/auth-provider.tsx](../frontend/src/providers/auth-provider.tsx) | Session state; any `401` returns the user to `/login` |
| [providers/theme-provider.tsx](../frontend/src/providers/theme-provider.tsx) | Light/dark theme, stored in `localStorage` |
| [pages/DashboardPage.tsx](../frontend/src/pages/DashboardPage.tsx) | Data source panel, filters, tabs, KPI cards; owns the custom columns and dialogs |
| [pages/ResultsGrid.tsx](../frontend/src/pages/ResultsGrid.tsx) | Panel Stats grid: per-Group-By columns and expansions, Panel Score popover, search, sort, paging, header toolbar (`TableToolActions`), `headerMinWidth` |
| [pages/RecruiterGrid.tsx](../frontend/src/pages/RecruiterGrid.tsx), [RecruiterKpiCards.tsx](../frontend/src/pages/RecruiterKpiCards.tsx) | Recruiter Stats tab |
| [pages/PendingTable.tsx](../frontend/src/pages/PendingTable.tsx) | Pending Candidates tab |
| [features/landing/components/](../frontend/src/features/landing/components/) | Home page hero, the read-only `RatioGuideModal` and the `CustomColumnModal` builder |
| [api/client.ts](../frontend/src/api/client.ts), [api/types.ts](../frontend/src/api/types.ts) | Fetch layer (session cookie, CSRF header, `ApiError`); `types.ts` mirrors the Java DTOs field for field |
| [utils/customRatio.ts](../frontend/src/utils/customRatio.ts) | Custom column formula engine and the variables per tab |
| [utils/columnInfo.ts](../frontend/src/utils/columnInfo.ts) | Hover text for every column heading |
| [utils/dashboardShared.ts](../frontend/src/utils/dashboardShared.ts) | Group By and Time Period vocabulary |
| [styles/tokens.css](../frontend/src/styles/tokens.css) | Design tokens (Shadcn naming, Wissen navy and orange, dark theme) |

State is local React state; there is no state library. Styling is CSS Modules
next to each component, built only from the tokens.

**Custom columns** are evaluated in the browser from each row's values. A
variable name lives in three places that must agree: `SAMPLE_VARS_BY_SCOPE` in
`customRatio.ts`, `rowToFormulaVars` in the matching grid, and the variable table
in `RatioGuideModal.tsx`. Columns are per tab and last for the browser session.

## 6. API reference

Every `/api/**` endpoint needs a signed-in session except the three public auth
endpoints. Every `POST` sends the `XSRF-TOKEN` cookie value as `X-XSRF-TOKEN`
(`client.ts` does this). Bad parameters return `400` with a message.

| Method and path | Purpose |
|---|---|
| `POST /api/auth/login` | Form `username`, `password`. `200`, `401` wrong credentials, `429` locked (5 failures, 15 min) |
| `POST /api/auth/logout` | Ends the session (`204`) |
| `GET /api/auth/me` | Current user or `401`; issues the CSRF cookie |
| `GET /api/auth/config` | Public. Whether self-registration is on, its domain and password length |
| `POST /api/auth/register` | Public, when registration is on. JSON `email`, `password` |
| `POST /api/uploads` | Multipart `file`, `r1r2Sheet`, `techEdSheet`, `techedFromZoho`. Replaces the in-memory workbook |
| `GET /api/uploads/current` | The workbook being served, or `204` |
| `GET /api/stats` | Panel Stats rows. `groupBy` (`PANELIST`, `SKILL`, `ROUND`, `DIRECTOR`, comma-separated), `from`/`to` or `period`, `includePending` (default `false`), `r2Fallback` (default `false`), `finalStatusJoined` (default `true`) |
| `GET /api/stats/rows` | The interviews behind one row (expansion) |
| `GET /api/pending` | Candidates with no final outcome, longest wait first |
| `GET /api/recruiters/stats` | Recruiter Stats rows; same period and outcome parameters |
| `GET /api/recruiters/candidates` | The candidates behind one recruiter (`recruiter` required) |
| `GET`/`POST /api/directors`, `/api/directors/mapping` | Director table admin. Dormant: director mapping will come from the director API |
| `GET /actuator/health` (+ `/liveness`, `/readiness`) | Public health probes |

Field-level detail for each response is in the DTO records under `api/dto/` and
their mirror in `frontend/src/api/types.ts`. Change both together.

## 7. Security, configuration and logging

**Sign-in.** Spring Security session login ([SecurityConfig](../backend/src/main/java/com/wissen/panelytics/config/SecurityConfig.java)).
Accounts come from `PANELYTICS_USERS` (`username:bcrypt-hash`) and, when
self-registration is on, the `registered_users` table. Outside the `dev` profile
the app will not start without accounts or with the dev password. Lockout after 5
failures for 15 minutes. The session cookie is `HttpOnly`, `SameSite=Lax` and
`Secure`; CSRF on every write; CSP, frame, referrer and permissions headers. This
login is interim until Entra ID SSO (roadmap, phase 5).

**Configuration.** Production-safe defaults in
[application.yml](../backend/src/main/resources/application.yml); local overrides in
[application-dev.yml](../backend/src/main/resources/application-dev.yml), which only
`mvn spring-boot:run` turns on. Every secret comes from the environment; the full
variable list is in [DEPLOYMENT.md](../DEPLOYMENT.md#3-configuration).

**Logging.** SLF4J with Spring Boot's default Logback, `INFO` for
`com.wissen.panelytics` in production and `DEBUG` in dev. Logs carry counts,
durations, parameters and statuses: an upload's file size and row counts, a stats
request's Group By and row count, a Zoho run's batches and timing, sign-in
failures and lockouts. **They never carry candidate or panelist names or emails,
passwords, hashes, tokens or file contents.** Keep it that way when adding a log
line. The frontend does not log in production; it reports errors on screen.

## 8. Plug-in points for API mode, PostgreSQL and report emails

These pieces are built and deliberately left in place, unused, so the planned
integrations plug in without restructuring. Each is marked in the code as a plug-in
point.

| Piece | State today | What activates it |
|---|---|---|
| `ingestion/DataSourceAdapter` | The interface every source implements | Add one implementation per source |
| `ingestion/InterviewNinjaAdapter` | Stub; throws `UnsupportedOperationException` | Implement it as the reader for the weekly Interview Ninja report email (R1/R2 attachment) once mailbox access is decided ([FUNCTIONAL_SPEC.md](FUNCTIONAL_SPEC.md), open decisions) |
| `ingestion/ZohoAdapter` + `ingestion/zoho/` | Working; used on demand by Excel upload | Call it from a scheduled job and store the rows instead of holding them in memory |
| `persistence/` entities and repositories, Flyway migrations (`db/h2/`, `db/postgresql/`) | Schema created on startup; only self-registered accounts are written today | An adapter saves `InterviewEntity` rows (appending, skipping a candidate+interviewer+round+date already stored) with an `UploadBatchEntity` per run |
| `StatsService` / `RecruiterStatsService` database fallback | Used when no workbook is loaded | Automatic: once the database has rows and no preview upload is loaded, the dashboard reads them with no code change |
| PostgreSQL | Driver on the classpath; migrations in `db/postgresql/` (verified on PostgreSQL 16, 23 Dec 2026), chosen automatically by `spring.flyway.locations: classpath:db/{vendor}` | Set `SPRING_DATASOURCE_URL`/`_USERNAME`/`_PASSWORD` (see [DEPLOYMENT.md](../DEPLOYMENT.md#database)) |
| `distribution_lists` and `report_runs` tables | Created by the V1 migration; no code uses them | The report scheduler (below) |
| `DirectorController`, `PanelistEntity.director` | Dormant; every panelist is "Unassigned" | The director API adapter writes the mapping |
| Frontend "Live API" toggle | Shows the planned API-mode panel; makes no API call | Wire it to the stored data source when API mode exists |

**Scheduled panel report emails (planned, configurable weekly or monthly).** The
design agreed for this, described in [ROADMAP.md](ROADMAP.md#phase-3--scheduled-report-emails):
one report builder used both by the scheduler and by an on-demand download, so an
emailed report can never disagree with the screen; the schedule (`WEEKLY` or
`MONTHLY`, day and time), recipients and format set in configuration under
`panelytics.reports.*`; each run recorded in `report_runs`; delivery through
Microsoft Graph or SMTP; and an alert when a run fails.

## 9. Build, test and verification

| Command | Where | What it checks |
|---|---|---|
| `mvn test` | `backend/` | All JUnit tests: domain rules, ingestion (Zoho against a local `MockWebServer`), services, security, API DTOs |
| `mvn test -Dtest=PanelStatsRegressionTest` | `backend/` | Panel output for the sample workbook against a recorded golden file. Re-record after a deliberate change with `-Dregression.record=true` and review the diff |
| `mvn test -Dtest=SampleWorkbookCoverageTest` | `backend/` | That the sample workbook still exercises every feature |
| `npm run build` | `frontend/` | Type check (`tsc -b`) and production bundle |
| `npm run lint` | `frontend/` | oxlint |
| `docker build -t panelytics .` | repo root | The production image |

There is no frontend test runner. CI ([ci.yml](../.github/workflows/ci.yml)) runs the
backend tests and the frontend build.

**Sample data.** [data/generate_sample_workbook.py](../data/generate_sample_workbook.py)
writes the invented sample workbook (comic-book character names, fictional clients)
and refuses to write if a feature stops being represented. Edit the script, never
the workbook. `Book 35.xlsx` at the repo root is a real export: restricted, never
used in tests or demos outside approved environments.

## 10. Known limits

- **One instance only.** Sessions, login-failure counts and the uploaded workbook
  are in memory. A restart signs everyone out and clears the upload.
- **One shared upload.** The second user to upload replaces the first user's data
  for everyone, by product decision.
- **Custom columns are per browser session**; persisting them per user is planned
  with SSO.
- **Panel Score weights are unvalidated** against hiring outcomes. The score is a
  proposal to read alongside its four inputs.
- **Director mapping** shows "Unassigned" until the director API exists.
