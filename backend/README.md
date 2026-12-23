# panelytics-backend

Java 21 + Spring Boot 3.3 backend for Panelytics: a framework-free, tested domain core
(`domain/`) holding every business rule; Excel ingestion behind a swappable adapter
interface, with an optional Zoho Recruit lookup for TechEd; a persistence layer ready for
API-mode data (H2 in memory by default, PostgreSQL in production); and the REST API behind
the dashboard.

**Audience:** backend engineers. The [master document](../README.md) lists every other
document. Business rules are defined in [docs/FUNCTIONAL_SPEC.md](../docs/FUNCTIONAL_SPEC.md);
the architecture, where each rule lives and the API-mode plug-in points are in
[docs/TECHNICAL_DESIGN.md](../docs/TECHNICAL_DESIGN.md).

## Verified

`mvn test` passes: **164 tests, 0 failures** (23 Dec 2026). They cover:

- the domain rules (`FinalOutcomeResolver`, `PassRateBenchmark`, `VerdictScorer`,
  `StatsAggregator`, `RecruiterStatsAggregator` and the parsing helpers), each with its
  own test class;
- `PanelStatsRegressionTest`, which pins every panel number for the bundled sample
  workbook against `src/test/resources/regression/panel-stats-golden.json`;
- `SampleWorkbookCoverageTest`, which checks the sample still exercises every feature;
- ingestion, with Zoho stood up as a local OkHttp `MockWebServer` (no test calls Zoho);
- sign-in and security rules (`SecurityConfigTest`) and the API DTOs.

The PostgreSQL migrations were run against PostgreSQL 16 on 23 Dec 2026 (see
[DEPLOYMENT.md](../DEPLOYMENT.md#database)).

```bash
mvn test                                          # everything
mvn test -Dtest=RoundDetectorTest                 # one class
mvn test -Dtest=RoundDetectorTest#methodName      # one method
mvn test -Dtest=PanelStatsRegressionTest -Dregression.record=true   # re-record after a deliberate panel change; review the diff
```

## Running it

```bash
cd backend
mvn spring-boot:run   # sign in as admin / admin@panelytics (dev profile only; see "Sign-in")
```

Starts on `http://localhost:8080` with the `dev` profile
(`application-dev.yml`: DEBUG logging, non-secure cookie over http, CORS for
`http://localhost:5173`). `pom.xml` turns that profile on for
`spring-boot:run` only; the packaged jar runs with the production defaults in
`application.yml`. The database is in-memory H2 (schema from
`src/main/resources/db/h2/`, run by Flyway on startup), and nothing
persists across restarts. Set `SPRING_DATASOURCE_URL`/`_USERNAME`/`_PASSWORD` to use
PostgreSQL instead; Flyway then runs `db/postgresql/` (see `DEPLOYMENT.md`).

**Logging.** `INFO` in production, `DEBUG` for `com.wissen.panelytics` in dev. Each API
request logs its parameters, row count and duration at `DEBUG`; uploads, the default
workbook, Zoho runs, sign-in outcomes, lockouts, registrations and rejected requests log at
`INFO`/`WARN`. Logs never contain candidate or panelist names or emails, usernames,
passwords, tokens or file contents.

## Sign-in

Spring Security (`config/SecurityConfig`) protects every `/api/**` endpoint
with a session cookie. Accounts come from `PANELYTICS_USERS`
(`username:bcrypt-hash`, comma-separated). The `dev` profile falls back to a
local-only `admin` / `admin@panelytics` account when `PANELYTICS_USERS` is unset
(`application-dev.yml`); outside that profile there is no default account, and
startup fails if `PANELYTICS_USERS` is empty or reuses that dev password
(`ConfiguredUsers.requireDeployable`). Make
a hash with `java -jar target/panelytics-backend.jar hash-password`.

Self-service registration (`panelytics.registration.*` in `application.yml`)
is off by default and on in the `dev` profile. When on, anyone with an email on
`allowed-email-domain` (default `wissen.com`) can create an account from the
login page and sign in straight away; accounts go in the `registered_users`
table (V3 migration) and sign-in checks them after `PANELYTICS_USERS`. There is
no approval step, no email verification and no rate limit on sign-ups yet.

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/auth/login` | Form-encoded `username`, `password`. Returns `200 {"username"}`, `401` for wrong credentials, `429` once the account is locked (5 failures → 15 min). |
| `POST` | `/api/auth/logout` | `204`; ends the session. |
| `GET` | `/api/auth/me` | `200 {"username"}` or `401`. Also issues the `XSRF-TOKEN` cookie. |
| `GET` | `/api/auth/config` | Public. `{"registrationEnabled", "allowedEmailDomain", "minPasswordLength"}`; the login page shows "Create an account" only when the flag is on. |
| `POST` | `/api/auth/register` | Public, JSON `{"email", "password"}`. `201 {"username"}` (does not sign in), `400` wrong domain / short password, `404` registration off, `409` email taken. |
| `GET` | `/actuator/health` | Public; `/liveness` and `/readiness` probes for the host. |

Every `POST` needs the `XSRF-TOKEN` cookie's value in an `X-XSRF-TOKEN`
header (`src/api/client.ts` does this for you). `SecurityConfigTest` covers
the rules above.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/uploads` | Upload the same two-sheet R1/R2 + TechEd workbook the original tool accepted (the real export names its sheets `R1_R2` and `TechEd`). `multipart/form-data`: `file`, `r1r2Sheet`, `techEdSheet` (optional). Session-based, not persisted — see note below. |
| `GET` | `/api/uploads/current` | The workbook stats are served from: `{filename, rowCount, defaultWorkbook, earliestInterviewDate, latestInterviewDate}`, or `204` when none. `defaultWorkbook` is true for the startup workbook from `panelytics.ingestion.default-workbook.location` (dev: the bundled `classpath:sample/sample_panel_stats.xlsx`; off elsewhere unless `PANELYTICS_DEFAULT_WORKBOOK` is set), which the first upload replaces. |
| `GET` | `/api/stats` | One row per bucket of the `groupBy` (comma-separated `PANELIST,SKILL,ROUND,DIRECTOR`). Query params: `period` (`YTD`\|`QTD`\|`YTY`, overrides `from`/`to`), `from`/`to` (ISO dates), `includePending` (default `false`: pending candidates left out of Hit Ratio), `r2Fallback` (default `false`), `finalStatusJoined` (default `true`). Each row carries `passRatePct`, `deviationPp`, `prMedianPct`, `verdict` (score, status, inputs — the Panel Score), `panelCount`, `panelsBySkill`, and a per-round breakdown (`r1`/`r2`/`techEd`: interviews, passes, rejects, pass rate, deviation, PRMedian, selected). |
| `GET` | `/api/stats/rows` | The interviews behind one aggregated row (row expansion). |
| `GET` | `/api/pending` | Candidates with no final outcome yet, with the panelist who passed them in their latest round, the last round passed and days waiting — longest wait first. |
| `GET` | `/api/recruiters/stats` | The Recruiters tab: one row per recruiter (`Scheduled By` on the candidate's earliest R1, worked out over all loaded data; the export's `Not Scheduled` counts as no recruiter), with candidates, interviews (R1/R2/TechEd), per-candidate R1/R2/TechEd clear rates, Selected/Rejected/Pending, `conversionRatePct`, `interviewsPerHire` (Interviews ÷ Selected, a plain ratio, null when nobody was selected), the five Final Status counts (`statusJoined`, `statusDroppedAfterSelect`, `statusDocumentMismatch`, `statusRejected`, `statusInProgress`, with `finalStatusAvailable`), top drop-off and recruiter mismatches. Same `period`/`from`/`to`/`includePending`/`r2Fallback`/`finalStatusJoined` params and defaults as `/api/stats`. See `docs/PRD_RECRUITER_ANALYSIS.md`. |
| `GET` | `/api/recruiters/candidates` | The candidates behind one recruiter row (row expansion). `recruiter` is required (a row's `recruiter`, matched ignoring case, or `Unassigned`); same period and final-select params. |
| `GET` / `POST` | `/api/directors`, `/api/directors/mapping` | Dormant plug-in point for the director API: no screen uses them yet, and every panelist is "Unassigned" until that API exists. |

**Excel upload is session-based, not persisted.** `/api/uploads` parses the
workbook and holds the rows in an in-memory `ExcelUploadStore` singleton —
it never writes to `InterviewEntity`/the database. A new upload replaces the
previous one outright, and a backend restart clears it. `/api/stats` and
`/api/pending` (via `StatsService`), and `/api/recruiters/*` (via `RecruiterStatsService`), read from that in-memory store whenever
it has data, falling back to the database otherwise. The database stays
reserved for live API ingestion (Interview Ninja / Zoho, Phase 4) — once
those adapters write real rows there, this same fallback picks them up with
no further changes needed.

## Zoho Recruit ingestion (TechEd, API mode)

`ZohoRecruitClient` calls `GET https://recruit.zoho.in/recruit/v2/Applications/search`
(`criteria=Email:in:{emails}`, `fields=Email,Application_Status,Status_Updated_Time`,
`page`/`per_page`, following `info.more_records`) with `Authorization: Bearer <token>`.
`ZohoTokenProvider` gets tokens from `POST https://accounts.zoho.in/oauth/v2/token`
(refresh-token grant), caches each until 60s before `expires_in` runs out, and on a
401 refreshes and retries the request once. A 429 is retried twice (Retry-After, else
1s/2s); other errors, timeouts and malformed bodies fail the run with an
`IngestionException`. `ZohoAdapter` maps each application to a TECHED row with the same
rules as the Excel TechEd sheet.

The client classes live in `ingestion/zoho/` and use Spring WebClient
(`spring-boot-starter-webflux`, configured in `ZohoWebClientFactory`); the app itself stays a
servlet/Tomcat app, and the calls block on the request thread. Runs are logged (start,
completion with counts and duration, failures, 401 retries, 429 waits; per-page detail at
DEBUG for `com.wissen.panelytics.ingestion.zoho`). Logs never contain credentials, tokens or
candidate emails — failures log the message and the cause's class name, not its stack trace,
because WebClient exception messages include the request URL. Tests stand Zoho up as an
OkHttp `MockWebServer`.

Configuration — credentials **only** from the environment (or Key Vault-injected env
vars), never `application.yml`:

| Env var | Purpose |
|---|---|
| `ZOHO_CLIENT_ID` | OAuth client ID |
| `ZOHO_CLIENT_SECRET` | OAuth client secret |
| `ZOHO_REFRESH_TOKEN` | Long-lived refresh token |

Without them the app starts normally and a Zoho TechEd lookup fails with "Zoho credentials
are not configured". Other `panelytics.zoho.*` keys (base URLs, timeouts, page size, email
batch size, 429 retries, refresh skew) have defaults in `ZohoProperties`.

## Not built yet

See [docs/ROADMAP.md](../docs/ROADMAP.md). In short:

- **Scheduled panel report emails** (weekly or monthly, configurable) and report download —
  phase 3. The `distribution_lists` and `report_runs` tables already exist.
- **API-mode ingestion stored in PostgreSQL** — phase 4. R1/R2 from the weekly Interview
  Ninja report email (`InterviewNinjaAdapter`, still a stub), TechEd from Zoho on a schedule
  (`ZohoAdapter`, already working), director mapping from the director API. These plug into
  the `DataSourceAdapter` interface and the existing persistence layer; the services' database
  fallback serves stored rows with no further change. [docs/TECHNICAL_DESIGN.md](../docs/TECHNICAL_DESIGN.md) §8
  lists every plug-in point and what activates it.
- **Entra ID single sign-on**, monitoring, a deployment pipeline — phase 5. CI (build and
  test) is in `.github/workflows/ci.yml`.
