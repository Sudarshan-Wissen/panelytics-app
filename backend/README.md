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

## What's written but NOT compiled/run here

`ingestion/ExcelUploadAdapter.java`, everything under `persistence/`,
`service/StatsService.java`, and everything under `api/` depend on Apache
POI and Spring (web, data-jpa, validation) — none of which this sandbox
could download. They're written to compile and follow Spring Boot
conventions, but treat them as **reviewed, not verified**, until `mvn
clean test` runs somewhere with real internet access. That's the first
thing to do with this codebase, before building on top of it.

## Running it (once you have internet access)

```bash
cd panelytics-backend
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
| `GET` | `/api/stats` | The funnel table / Group By Director-Skill / YTD-QTD-YTY view. Query params: `groupBy` (comma-separated `PANELIST,SKILL,ROUND,DIRECTOR`), `period` (`YTD`\|`QTD`\|`YTY`, overrides `from`/`to`), `from`/`to` (ISO dates), `includePending`, `techEdSelect`/`r2Fallback`/`finalStatusJoined` (the Final select criteria toggles). |
| `GET` | `/api/pending` | Candidates with no terminal outcome yet. |
| `GET` / `POST` | `/api/directors`, `/api/directors/mapping` | Admin screen backing for Panel → Director mapping, until the Zoho API for it exists. |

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
- `InterviewNinjaAdapter` / `ZohoAdapter` — stubbed, throw
  `UnsupportedOperationException` with a clear message; implement once API
  credentials exist (Phase 4). Nothing else in the codebase needs to
  change when that happens — that's the point of the `DataSourceAdapter`
  interface.
- Auth (Azure AD), observability, CI/CD — Phase 5.

## Next concrete step

1. `mvn clean test` with real internet access to confirm the full build
   (not just the domain core) compiles as expected.
2. Point `application.yml` at a real Postgres instance and re-run the
   Flyway migration against it.
3. Wire the Director-mapping admin screen in the frontend to
   `/api/directors/mapping` so Group By Director has real data to group
   with, not just "Unassigned".
