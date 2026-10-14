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
- `VerdictScorer` — the 40/25/25/10 composite, Good/OK/Bad bands, Low sample
  gate. Computed server-side so a future report shows the same Verdict.
- `StatsAggregator` — per-round final outcomes and cleared-next counts
  (`RoundBreakdown`), distinct panels per row and per skill.

`smoke/SmokeTest.java` is stale: it predates the `resultLabel` field on
`InterviewRow` and no longer compiles. The JUnit suite supersedes it.

## Running it

```bash
cd backend
mvn spring-boot:run
```

Starts on `http://localhost:8080` with an in-memory H2 database (schema
from `src/main/resources/db/migration/V1__init.sql`, run automatically by
Flyway on startup). Nothing persists across restarts until you point
`application.yml` at a real Postgres instance — see the commented
datasource block in that file.

## Endpoints

| Method | Path | Purpose |
|---|---|---|
| `POST` | `/api/uploads` | Upload the same two-sheet R1/R2 + TechEd workbook the original tool accepted. `multipart/form-data`: `file`, `r1r2Sheet`, `techEdSheet` (optional). Session-based, not persisted — see note below. |
| `GET` | `/api/stats` | One row per bucket of the `groupBy` (comma-separated `PANELIST,SKILL,ROUND,DIRECTOR`). Query params: `period` (`YTD`\|`QTD`\|`YTY`, overrides `from`/`to`), `from`/`to` (ISO dates), `includePending` (default `false`: pending candidates left out of Hit Ratio), `r2Fallback` (default `false`), `finalStatusJoined` (default `true`). Each row carries `passRatePct`, `deviationPp`, `prMedianPct`, `verdict` (score, band, inputs), `panelCount`, `panelsBySkill`, and a per-round breakdown (`r1`/`r2`/`techEd`: interviews, passes, rejects, pass rate, deviation, PRMedian, selected). |
| `GET` | `/api/stats/rows` | The interviews behind one aggregated row (row expansion). |
| `GET` | `/api/pending` | Candidates with no final outcome yet, with the panelist who passed them in their latest round, the last round passed and days waiting — longest wait first. |
| `GET` / `POST` | `/api/directors`, `/api/directors/mapping` | Legacy admin endpoints. Not part of the agreed design: director mapping will come from a director API; until then every panelist is "Unassigned". |

**Excel upload is session-based, not persisted.** `/api/uploads` parses the
workbook and holds the rows in an in-memory `ExcelUploadStore` singleton —
it never writes to `InterviewEntity`/the database. A new upload replaces the
previous one outright, and a backend restart clears it. `/api/stats` and
`/api/pending` (via `StatsService`) read from that in-memory store whenever
it has data, falling back to the database otherwise. The database stays
reserved for live API ingestion (Interview Ninja / Zoho, Phase 4) — once
those adapters write real rows there, this same fallback picks them up with
no further changes needed.

## Not built yet (by design — see the architecture plan's phasing)

- Report generation (PDF/Excel) and the monthly scheduled email — Phase 3.
- API-mode ingestion (Phase 4, `docs/FUNCTIONAL_SPEC.md`): R1/R2 from the
  weekly Interview Ninja Excel report emailed to a Panelytics mailbox (there
  is no Interview Ninja API — `InterviewNinjaAdapter` should become an
  email-attachment adapter), TechEd from the Zoho API (`ZohoAdapter`), and a
  director API. Both adapters are stubs that throw
  `UnsupportedOperationException` until the open decisions in the spec are
  answered. Nothing else in the codebase needs to
  change when that happens — that's the point of the `DataSourceAdapter`
  interface.
- Auth (Azure AD), observability, CI/CD — Phase 5.

## Next concrete step

1. Point `application.yml` at a real Postgres instance and re-run the
   Flyway migration against it.
2. Once the spec's open decisions are answered (mailbox access, director API,
   weekly report format), build API-mode ingestion — see
   `docs/IMPLEMENTATION_PLAN.md`, "Not in this plan".
