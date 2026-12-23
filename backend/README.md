# panelytics-backend

Java 21 + Spring Boot 3 backend for Panelytics, implementing Phase 0–2 of
`panelytics_production_architecture_plan.md`: a framework-free, tested
domain core; Excel ingestion behind a swappable adapter interface; a
Postgres-backed (H2 for local dev) persistence layer; and a REST API
serving the funnel table, Group By Director/Skill, YTD/QTD/YTY, and the
Pending-interviews view.

## What's fully implemented and verified

Everything under `src/main/java/com/wissen/panelytics/domain/` has **zero
dependencies outside the JDK** and is covered by the JUnit tests under
`src/test`. This is the highest-value, correctness-critical part of the
whole system — the rules that decide whether a panelist looks "Strong" or
"Miscalibrated" — and it's the part most worth trusting.

It's also the part that could actually be compiled and run in the sandbox
this was built in, which has no route to Maven Central (confirmed: a
direct `curl` to `repo.maven.apache.org` returns 403). A dependency-free
smoke test exercising this exact code — round detection, result mapping,
the Pending/Rejected split, and a full aggregation matching the sample
dataset used to visually test the frontend earlier in this project — was
compiled with plain `javac` and run with plain `java`, no Maven, no
Spring, no JUnit jar. All 22 checks passed. See the project's chat history
for the transcript; the equivalent, idiomatic JUnit 5 version of those same
checks lives in `src/test/java/com/wissen/panelytics/domain/` and will run
via `mvn test` anywhere with normal internet access.

## Full build verified (7 Oct 2026)

`mvn clean test` now runs end to end with real Maven Central access: the
whole backend compiles (ingestion, persistence, service, API) and **60 JUnit
tests pass**. The app was also run (`mvn spring-boot:run`) and exercised
over HTTP with the sample workbook: upload, `/api/stats` for every Group By,
and `/api/pending`. See `docs/IMPLEMENTATION_PLAN.md` for what each step
verified.

Business rules follow `docs/FUNCTIONAL_SPEC.md`. The ones added for it, all
pure `domain/` classes with their own tests:

- `FinalOutcomeResolver` — TechEd always final when present; R2 fallback off
  by default (`FinalSelectSettings`); an R2 pass with no TechEd yet is Pending.
- `PassRateBenchmark` — PRMedian per round (median Pass Rate of panelists
  with ≥ 5 interviews in that round) and the interview-weighted row deviation.
- `VerdictScorer` — the 40/25/25/10 composite behind the Panel Score, plus the
  Low-sample gate. Computed server-side so a future report shows the same score.
  It returns a number and a `ScoreStatus` (SCORED / LOW_SAMPLE /
  INSUFFICIENT_DATA) describing the data; there are deliberately no Good/OK/Bad
  bands (product decision, 16 Dec 2026).
- `StatsAggregator` — per-round final outcomes and cleared-next counts
  (`RoundBreakdown`), distinct panels per row and per skill.

`smoke/SmokeTest.java` is stale: it predates the `resultLabel` field on
`InterviewRow` and no longer compiles. The JUnit suite supersedes it.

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
`src/main/resources/db/migration/`, run by Flyway on startup), and nothing
persists across restarts. `V1__init.sql` is not PostgreSQL-compatible yet; see
`DEPLOYMENT.md`.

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
| `GET` / `POST` | `/api/directors`, `/api/directors/mapping` | Legacy admin endpoints. Not part of the agreed design: director mapping will come from a director API; until then every panelist is "Unassigned". |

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

## Not built yet (by design — see the architecture plan's phasing)

- Report generation (PDF/Excel) and the monthly scheduled email — Phase 3.
- API-mode ingestion (Phase 4, `docs/FUNCTIONAL_SPEC.md`): R1/R2 from the
  weekly Interview Ninja Excel report emailed to a Panelytics mailbox (there
  is no Interview Ninja API — `InterviewNinjaAdapter` should become an
  email-attachment adapter) and a director API. `InterviewNinjaAdapter` is
  still a stub that throws `UnsupportedOperationException` until the open
  decisions in the spec are answered; TechEd from Zoho is built (above). Nothing else in the codebase needs to
  change when that happens — that's the point of the `DataSourceAdapter`
  interface.
- Azure AD / Entra ID SSO (replacing the interim `PANELYTICS_USERS` login),
  observability, a deployment pipeline — Phase 5. CI (build + test only) is in
  `.github/workflows/ci.yml`.

## Next concrete step

1. Point `application.yml` at a real Postgres instance and re-run the
   Flyway migration against it.
2. Once the spec's open decisions are answered (mailbox access, director API,
   weekly report format), build API-mode ingestion — see
   `docs/IMPLEMENTATION_PLAN.md`, "Not in this plan".
