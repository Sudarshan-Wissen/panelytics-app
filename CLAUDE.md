# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

`panelytics-app` is the Java/Spring Boot + React rebuild of Panelytics, an
internal Wissen tool that analyses interview-panel performance (hit
ratios, funnel drop-off, panel-to-director rollups) so senior management
can see which panels/skills need attention.

## Repo layout

```
panelytics-app/
├── backend/     Java 21 + Spring Boot 3, Maven build
├── frontend/    React 19 + TypeScript, Vite build
├── vanilla/     Standalone HTML/CSS/JS prototype (not wired to backend/frontend)
├── docs/        Functional spec (source of truth), PRDs (panel, recruiter), technical design,
│                process guide, roadmap; archive/ holds superseded docs
├── data/        Sample dataset extracted from the sample workbook, plus
│                generate_sample_workbook.py, which writes it
├── demo/        Senior-management demo deck (deck/ is the artifact's source,
│                screenshots/ the captures it uses) and older .pptx decks
├── Dockerfile   One image: builds frontend + backend, Spring Boot serves both (see DEPLOYMENT.md)
└── .github/workflows/ci.yml   Build + test only; nothing deploys automatically
```

There is no root build file tying `backend/` and `frontend/` together —
treat them as two independent projects you `cd` into. Say which one you
mean when giving instructions that could apply to both (e.g. "add a
test" — backend or frontend?).

`README.md` (repo root) is the **master document**: it links every doc and the
key code, and says which doc is for whom. `docs/ROADMAP.md` holds the phasing
(what is built, the agreed design for scheduled report emails, API mode stored in
PostgreSQL, SSO) and `docs/TECHNICAL_DESIGN.md` the architecture, API reference,
logging rules and the dormant plug-in points for API mode. The original phased
plan is `docs/archive/PRODUCTION_ARCHITECTURE_PLAN.md`, kept for history.
`docs/PROCESS_GUIDE.md` is the user-facing how-to; update it when a feature's
behaviour or labels change.
`panel_hit_ratio_tool.html` and `vanilla/` are earlier/parallel
standalone prototypes of the same tool, kept for reference — they are
not built or imported by `backend/` or `frontend/`. `Book 35.xlsx` is a **real** Interview Ninja export (sheets `R1_R2` /
`TechEd`) — the shape the deployed app will receive. `sample_panel_stats.xlsx` is
**invented** data generated to match it column for column, bundled as the
sample workbook; `data/` holds CSV/JSON extracts of it plus
`data/dataset_summary.md`, which lists what the sample deliberately covers.
Neither is real candidate data in the sample's case; treat `Book 35.xlsx` as
restricted.

`docs/FUNCTIONAL_SPEC.md` is the **source of truth for product
behaviour**: final-outcome rules, Pass Rate, the per-round PRMedian
benchmark and deviation, Hit Ratio, the Panel Score, the four Group By
views, grid columns, time periods, the Pending tab and API-mode ingestion.
Read it before touching any business rule, metric, the dashboard table or
ingestion. Its "Changes built" table lists where the current code still
differs from the agreed behaviour (only API-mode ingestion), and its "Open
decisions" table lists what is still waiting on other teams. The rest of
`docs/` (PRDs, technical design, process guide, roadmap) is kept in line with it.

`docs/archive/VERDICT_TABLE_SPEC.md` is the earlier design spec for the
results table. Its product decisions (Selection % numerator, mean vs.
median benchmark, rules vs. composite) are superseded by
`docs/FUNCTIONAL_SPEC.md`; it is still useful for colour tokens, contrast
and mark specs (§5, §7).

Read `backend/README.md` and `frontend/README.md` before making
non-trivial changes to either side — they document what's verified vs.
not, and the concrete "next step" for each.

## Where this app came from

This codebase was generated from an earlier single-file HTML/JS tool
(`panel_hit_ratio_tool.html`) that already had all the domain logic
working, just not production-shaped. The Java domain layer here is a
deliberate **port**, not a lift-and-shift — same rules, idiomatic Java.
One rule was deliberately changed in the port (see
`FinalOutcomeResolver.java`): an R1-pass candidate with no R2/TechEd data
now resolves to `PENDING` instead of silently reading as `REJECTED`. A
second, adjacent edge case (TechEd data exists but the "use TechEd"
setting is toggled off, and there's no R2 data either) was **deliberately
left as-is** in the port. That decision has since been made in
`docs/FUNCTIONAL_SPEC.md`: a TechEd decision is always final when it
exists, the R2 fallback is off by default, and an R2 pass with no TechEd
yet is `PENDING`. Implemented and tested (`FinalOutcomeResolverTest`).

## Build status

The full backend now compiles and its tests pass with `mvn clean test`
(164 tests, verified 22 Dec 2026, including `SecurityConfigTest` for sign-in), and the app has been run end to end
against the sample workbook, which is bundled at
`backend/src/main/resources/sample/sample_panel_stats.xlsx` (a copy of the root
`sample_panel_stats.xlsx`). `service/PanelStatsRegressionTest` compares the panel
output for that workbook (`/api/stats` for every Group By, Pending, every
drill-down) with `src/test/resources/regression/panel-stats-golden.json`;
after a deliberate panel change, re-record it with
`mvn test -Dtest=PanelStatsRegressionTest -Dregression.record=true` and
review the golden file's diff. `SampleWorkbookCoverageTest` separately
asserts that the sample still exercises every feature (every Panel Score
status and a spread of scores, both Pending reasons, every round spelling, all
five Final Status groups, and so on) — regenerate the sample rather than weaken
it if one starts failing. The sample is generated by
`data/generate_sample_workbook.py`, which is scenario-first and refuses to write
if a behaviour stops being represented; edit that script, never the workbook. The Zoho tests stand Zoho up as a local OkHttp
`MockWebServer`; nothing in the suite calls the real Zoho API. (The old
dependency-free `smoke/` test was removed on 23 Dec 2026; the JUnit suite covers it.)

`docs/archive/IMPLEMENTATION_PLAN.md` records the October functional-spec build
step by step, with what each step verified.

## Backend: backend/

Java 21, Spring Boot 3.3, Maven. Key facts:

- `domain/` and `domain/model/` — **zero dependencies outside the JDK**.
  This is the correctness-critical business logic (round detection,
  pass/fail mapping, final-outcome resolution, aggregation across
  arbitrary group-by dimensions, the per-round PRMedian benchmark in
  `PassRateBenchmark`, the Panel Score in `VerdictScorer`, and recruiter
  attribution in `RecruiterStatsAggregator`). If you're asked to change a
  business rule, it almost certainly lives here. Keep it framework-free —
  that's what makes it independently testable and portable.
- `ingestion/` — `DataSourceAdapter` interface. `ExcelUploadAdapter`
  (Apache POI) reads the R1/R2 sheet and takes TechEd either from the
  TechEd sheet or, when constructed with a `ZohoRecruitClient`, from
  `ZohoAdapter`: every R1/R2 candidate email is looked up in Zoho and
  mapped to TechEd rows with the same skill/`Teched`-panelist attribution
  as the sheet. `UploadController` chooses per request from the
  `techedFromZoho` param (the dashboard's "Fetch TechEd from Zoho"
  checkbox). `InterviewNinjaAdapter` is still a Phase-4 stub that throws
  `UnsupportedOperationException`.
- `ingestion/zoho/` — the Zoho Recruit client, on Spring WebClient
  (`spring-boot-starter-webflux`; the app itself stays a Tomcat/MVC app and
  blocks on the calls). `ZohoRecruitClient` calls the Applications search
  API in batches of 50 emails, up to 5 batches in parallel, following
  `more_records`, refreshing the token once on a 401 and backing off on a
  429. `ZohoTokenProvider` caches the OAuth refresh-token grant.
  `ZohoProperties` binds `panelytics.zoho.*`; `config/ZohoConfig` wires the
  beans. Credentials come only from `ZOHO_CLIENT_ID` / `ZOHO_CLIENT_SECRET` /
  `ZOHO_REFRESH_TOKEN` and must never be written into `application.yml` or
  logged. Logs carry counts and statuses only, never emails or tokens.
- `persistence/` — JPA entities are intentionally denormalized (e.g.
  `InterviewEntity` stores panelist/skill/round as plain strings, not
  FKs) to match how the Excel source actually looks. `PanelistEntity` has
  a flat "current director" field rather than a history table — a v1
  simplification, noted in the architecture plan.
- `service/StatsService.java` — the single seam between persistence and
  the domain core. If you need to change how stats get computed for the
  API, this is usually the right layer, not the controllers.
  `service/RecruiterStatsService.java` is its sibling for the Recruiters tab:
  same source and period filter, but each candidate's recruiter (the
  `Scheduled By` on their earliest R1, `InterviewRow.scheduledBy`) is worked
  out over all loaded rows. It never feeds panel stats. Two rules live only
  here, deliberately kept out of panel analytics: the export's
  `Not Scheduled` placeholder reads as "no recruiter" rather than a person,
  and every TechEd `Final Status` wording funnels into five groups (Joined,
  Dropped after select, Document mismatch, Rejected, In progress). Rules:
  `docs/PRD_RECRUITER_ANALYSIS.md`; the 90-day recruiter lock there is
  deliberately deferred to phase 2.
- `service/ExcelUploadStore.java` — holds the most recently uploaded
  workbook's parsed rows in memory (this process only), never in the
  database. Product decision: Excel upload is a session-based preview path,
  not a persistence path; a new upload replaces the previous one outright.
  `StatsService` reads from this store when it has data, falling back to
  the database (empty until a live adapter exists) otherwise — see
  `backend/README.md` for the full rationale. `service/DefaultWorkbookLoader`
  fills it at startup from `panelytics.ingestion.default-workbook.location`
  (on in dev with `classpath:sample/sample_panel_stats.xlsx`, off by default
  elsewhere) so the dashboard isn't empty; the dashboard reads
  `GET /api/uploads/current` on load, and the first upload replaces it.
- `config/SecurityConfig` — Spring Security: every `/api/**` endpoint needs a
  signed-in session (cookie `PANELYTICS_SESSION`), CSRF via the
  `XSRF-TOKEN` cookie / `X-XSRF-TOKEN` header, account lockout
  (`LoginAttemptLimiter`), CSP and security headers. Accounts come only from
  `PANELYTICS_USERS` (`username:bcrypt-hash`, parsed by `ConfiguredUsers`).
  There is deliberately no default account outside the `dev` profile, which
  falls back to `admin` / `admin@panelytics` when `PANELYTICS_USERS` is unset
  (`application-dev.yml`); in any other profile startup fails if there are no
  accounts or one reuses that dev password. `java -jar … hash-password` makes
  a hash. This is the interim login until Entra ID SSO (Phase 5).
- `config/SpaWebConfig` — serves the built frontend from `classpath:/static`
  (the Docker build copies `frontend/dist` there) with an `index.html` fallback
  for client routes. `application.yml` holds production-safe defaults;
  `application-dev.yml` is turned on only by `mvn spring-boot:run` (pom.xml).
- `api/` — plain REST controllers: `StatsController` (funnel/group-by
  view), `PendingController`, `RecruiterController` (`/api/recruiters/stats`,
  `/api/recruiters/candidates`), `UploadController`, `DirectorController`,
  `AuthController` (`/api/auth/me`, plus public `/api/auth/config` and
  `/api/auth/register` for self-service sign-up via `service/RegistrationService`,
  gated by `panelytics.registration.*`: off by default, on in dev, @wissen.com
  only, stored in `registered_users`), and `ApiExceptionHandler` (bad input → 400).
  Query params and request shapes are documented in `backend/README.md`.
- Flyway migrations: `src/main/resources/db/h2/` (H2) and `db/postgresql/` (PostgreSQL),
  chosen by `classpath:db/{vendor}`; every version exists in both. Add a
  new `V4__...sql` (in both folders) for schema changes — don't edit `V1` once it's been
  run against any real database.
- Dev database is H2 in-memory (`application.yml`); nothing persists
  across restarts until that's pointed at Postgres.

Run it: `mvn spring-boot:run` (port 8080). Test everything: `mvn test`.
Run a single test class: `mvn test -Dtest=RoundDetectorTest`; a single
method: `mvn test -Dtest=RoundDetectorTest#methodName`.

## Frontend: frontend/

React 19 + TypeScript + Vite, using React Router 7. This side was
rebuilt from scratch. It **is** wired
to the backend — `src/api/client.ts` holds the fetch layer and
`src/api/types.ts` mirrors the Java DTOs. There is no fixture-data
fallback: a backend that isn't running surfaces as an `ApiError`.

Current actual structure:

- `src/routes/index.tsx` — the only router config: `/login` (`LoginPage`,
  public) and `/register` (`RegisterPage`, public; linked from the login page
  only when `GET /api/auth/config` reports registration on), plus `/` (`HomePage`) and `/dashboard` (`DashboardPage`) wrapped in
  `RequireAuth` from `src/features/auth`, all under a shared `Navbar` from
  `src/features/navigation` (it shows the user and Sign out once signed in).
- `src/providers/auth-provider.tsx` + `src/hooks/use-auth.ts` — the session:
  `fetchCurrentUser` on load, `signIn`/`signOut`. A `401` from any data call
  (`setUnauthorizedHandler` in `client.ts`) drops the user back to `/login`.
- `src/pages/HomePage.tsx` — renders `Hero` from `src/features/landing`
  (marketing/landing content: `Hero`, `HeroVisual`, `RatioGuideModal`).
- `src/pages/DashboardPage.tsx` — the analytics dashboard, and the
  longest file in the frontend. Fetches real data via `fetchStats` /
  `uploadWorkbook` from `src/api/client.ts`; Group By and Time Period
  drive the request, and the "Live API Mode" vs. "Excel Upload" toggle
  switches ingestion path for real. The upload panel's "Fetch TechEd from
  Zoho" checkbox is sent as `techedFromZoho` to `/api/uploads`. It renders
  the filter bar and KPI cards and hands the rows to `ResultsGrid`.
- `src/pages/ResultsGrid.tsx` — the ag-Grid results table (sort, search,
  pagination, row expansion, Panel Score popover, custom columns), with its
  own columns and expansion per Group By view (`viewCols`,
  `CHILD_DIMENSIONS`). It does **not** compute metrics: Pass Rate,
  PRMedian, Deviation and the Panel Score arrive from the API, computed by
  `domain/PassRateBenchmark` and `domain/VerdictScorer` on the backend.
  **The Panel Score carries no Good/OK/Bad label and no judgement colour**
  (product decision, 16 Dec 2026): the app reports a number out of 100 and the
  four inputs behind it. `Verdict.ScoreStatus` is about the data (SCORED,
  LOW_SAMPLE, INSUFFICIENT_DATA), not the panel. Don't reintroduce bands.
  The popover's closing **Reading** (`panelReading`) is built from Deviation,
  Hit Ratio and cleared-next-round only — never from the score, whose weights
  are unvalidated — states observations rather than verdicts, and uses no
  pronouns for the panelist. `docs/FUNCTIONAL_SPEC.md` has the wording table.
  Change a metric definition there (with its tests), not in the grid.
- `src/pages/PendingTable.tsx` — the Pending Candidates tab (third tab).
- `src/pages/RecruiterGrid.tsx` + `RecruiterKpiCards.tsx` — the Recruiter
  Stats tab (second tab; Group By is hidden while it's open). Tabs, in
  order: Panel Stats, Recruiter Stats, Pending Candidates. It imports
  `gridTheme`, `RowDetailsSkeleton` and `compareSortValues` from
  `ResultsGrid.tsx` and reuses its CSS modules so the two grids look the
  same. Metrics come from `/api/recruiters/*`; the grid only formats them. It
  has its own Ratio Guide and Custom column buttons (`TableToolActions` in
  `ResultsGrid.tsx`; the guide is read-only, the builder is `CustomColumnModal`)
  and its own custom ratio columns, kept separate
  from the panel ones because the two tables expose different variables.
  Seven columns (Recruiter, Candidates, Interviews, R1 Clear Rate, Conversion
  Rate, Interviews per Hire, Top Drop-off): R2/TechEd clear rates, Selected and
  Pending were cut on 22 Dec 2026 to fit the width, and live in the row
  expansion and the Conversion hover. Think twice before adding a column back.
- `src/features/navigation/` — `Navbar`, `ThemeToggle`.
- `src/providers/theme-provider.tsx` + `src/hooks/use-theme.ts` — light/dark
  theme context, persisted to `localStorage` under `panelytics-theme`.
- `src/components/ui/` — shared primitives (currently just `Button`).
- `src/api/` — `client.ts` (fetch wrappers + `ApiError`) and `types.ts`,
  which mirrors the backend DTOs field-for-field. Keep `types.ts` in step
  with `api/dto/*.java` — it documents itself as a mirror.
- `src/utils/customRatio.ts` — the user-defined-formula engine ported from
  `panel_hit_ratio_tool.html`: `evaluateFormula`, `validateFormula`, and
  `SAMPLE_VARS_BY_SCOPE`, the variable names a formula may reference. There are
  two scopes: `panel` (`Interviews`, `Passes`, `HitRatio`, `PassRate`,
  `PRMedian`, `Deviation`, `Rejects`, …) and `recruiter` (`Candidates`,
  `ConversionRate`, `R1ClearRate`, `Joined`, `Mismatches`, …). A variable name
  lives in three places that must agree: this file's sample values, the
  `rowToFormulaVars` in the matching grid, and the variable table in
  `RatioGuideModal`.
- `src/utils/columnInfo.ts` — the hover text for every column heading (both
  grids, the expansion tables, the Pending table). Add a line here when you add
  a column. Grid column widths come from `headerMinWidth(label)` in
  `ResultsGrid.tsx`, so a long heading widens its column instead of being cut
  off; the sort arrow sits in the header cell's right padding and takes no width.
- `src/styles/tokens.css` — design tokens (Wissen Navy `#1A2D58`, Orange
  `#FF7E3E`). Reuse these CSS variables rather than hardcoding colors.
  It follows **Shadcn naming** (`--background`, `--foreground`, `--card`,
  `--primary`, `--muted`/`--muted-foreground`, `--destructive`) over a
  Tailwind-slate ramp, plus `--good`/`--watch`/`--poor`/`--neutral`
  triples each with a `-bg` and `-border`, and a full `[data-theme="dark"]`
  block. Two traps when porting CSS in from the older prototypes:
  `--muted` here is a muted *background* (muted text is
  `--muted-foreground`), and there is no `--accent` — navy is `--primary`,
  while `--accent-color` is orange.
- CSS Modules (`*.module.css`) are the styling convention throughout,
  colocated with their component.
- `ag-grid-react` backs `ResultsGrid.tsx`. There is no chart library (`recharts`
  was removed unused on 23 Dec 2026); trend charts wait for stored history.
- The Live API / Excel switch in `DashboardPage.tsx` is the hook for API mode;
  it calls nothing yet. Keep it.

The dashboard is already wired to the backend, so it needs the backend
running to show anything. `src/api/client.ts` calls its own origin by default:
Vite proxies `/api` to `http://localhost:8080` in dev, and in production Spring
Boot serves the frontend. `VITE_API_BASE` overrides this for a cross-origin
backend. Every request sends the session cookie, and writes also send the CSRF
header. There is deliberately no
fixture fallback — if you want one for demos, add it consciously rather
than assuming it was there.

Run it: `npm install && npm run dev` (default port 5173; the backend must
be running on 8080; under `mvn spring-boot:run` sign in as `admin` /
`admin@panelytics`, otherwise set `PANELYTICS_USERS`). Build it: `npm run build` (`tsc -b && vite build`). Lint it:
`npm run lint` (oxlint). No test runner is configured (no Vitest/Jest) —
ask before assuming one exists.

## What's not built (by design)

Per `docs/ROADMAP.md`:

- **Phase 3** — scheduled panel report emails, weekly or monthly as configured
  (`panelytics.reports.*`, design in the roadmap), with an on-demand download
  from the same report builder. No backend endpoint or frontend UI for this yet;
  the `distribution_lists` and `report_runs` tables already exist (V1 migration).
- **Phase 4** — API-mode ingestion, as defined in
  `docs/FUNCTIONAL_SPEC.md`: R1/R2 from the weekly Interview Ninja Excel
  report emailed to a Panelytics mailbox (appended, skipping duplicates —
  there is no Interview Ninja API), TechEd from the Zoho API, and
  panelist-to-director mapping from a director API. Until the director API
  exists every panelist is "Unassigned". The Zoho client and `ZohoAdapter`
  are built but only used by Excel upload's on-demand TechEd lookup, and
  nothing they fetch is stored. `InterviewNinjaAdapter` is still a stub.
  Excel upload is the only working ingestion path today. API-mode data is to
  be **stored in PostgreSQL**; the plug-in points (adapter interface,
  persistence layer, the services' database fallback, the Live API toggle)
  are built and deliberately kept though unused — `docs/TECHNICAL_DESIGN.md`
  §8 lists them. Don't remove them as dead code.
- **Phase 5** — Azure AD/Entra ID SSO (replacing the interim
  `PANELYTICS_USERS` login), observability, a deployment pipeline. The Docker
  image, CI (build/test) and `DEPLOYMENT.md` already exist.

Don't build ahead into these phases unless explicitly asked — the roadmap
has the reasoning for the ordering.

## Conventions

- No linter/formatter config is enforced project-wide beyond
  oxlint with its default rules in the frontend (`npm run lint`; no config file) and
  standard `mvn` conventions in the backend. Match existing style in the
  file you're editing rather than introducing a new convention.
- Comments in the backend domain layer that flag a deliberate design
  decision (search for "product decision" or "deliberately") are there
  because a past change was scoped narrowly on purpose — read them
  before "fixing" something nearby.
- Logging: SLF4J, counts/durations/statuses only. Never log candidate or
  panelist names or emails, passwords, hashes, tokens or file contents
  (`docs/TECHNICAL_DESIGN.md` §7). The frontend doesn't log in production.
- When a change alters what a user sees or a number means, update
  `docs/FUNCTIONAL_SPEC.md` and `docs/PROCESS_GUIDE.md` in the same change.
- This is an internal Wissen tool, not client-facing software — but it
  will eventually process real candidate/panelist data. Don't hardcode
  real names/emails into fixtures, migrations, or tests beyond what's
  already there for illustration.
