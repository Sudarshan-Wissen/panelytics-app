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
├── smoke/       Dependency-free smoke test for the backend domain layer
├── vanilla/     Standalone HTML/CSS/JS prototype (not wired to backend/frontend)
└── data/        Sample dataset extracted from the sample workbooks, for reference
```

There is no root build file tying `backend/` and `frontend/` together —
treat them as two independent projects you `cd` into. Say which one you
mean when giving instructions that could apply to both (e.g. "add a
test" — backend or frontend?).

`panelytics_production_architecture_plan.md` (repo root) is the full
phased plan this app implements — worth reading if a task touches
business rules or phasing and the answer isn't obvious from the code.
`panel_hit_ratio_tool.html` and `vanilla/` are earlier/parallel
standalone prototypes of the same tool, kept for reference — they are
not built or imported by `backend/` or `frontend/`. `Book 35.xlsx` /
`Panel_stats.xlsx` and `data/` (CSV/JSON extracts + `data/dataset_summary.md`)
are sample workbooks/data used to exercise ingestion and are not real
candidate data.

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
left as-is** — it's flagged in a code comment as a product decision to
revisit, not something to "fix" opportunistically.

## First thing to do here

The backend was built in a sandboxed environment with **no route to
Maven Central** (confirmed via a direct 403 from `repo.maven.apache.org`),
so only the dependency-free `domain/` package was ever actually compiled
and run there — via plain `javac`/`java`, not Maven, covered by a
22-assertion smoke test (`smoke/SmokeTest.java`, all passing). Everything
else in the backend — ingestion (Apache POI), persistence (Spring Data
JPA), the service layer, and the REST controllers — is written and
reviewed but **has never been compiled with Maven**, only read for
correctness.

If you have real internet access, close that gap first:

```bash
cd backend
mvn clean test
```

If that fails, it's most likely a missing import, a Spring annotation
typo, or a POI API mismatch — not a business-logic bug, since the logic
itself was already verified independently. Fix compile errors there
before trusting anything above the `domain/` package.

## Backend: backend/

Java 21, Spring Boot 3.3, Maven. Key facts:

- `domain/` and `domain/model/` — **zero dependencies outside the JDK**.
  This is the correctness-critical business logic (round detection,
  pass/fail mapping, final-outcome resolution, weighted aggregation
  across arbitrary group-by dimensions). If you're asked to change a
  business rule, it almost certainly lives here. Keep it framework-free —
  that's what makes it independently testable and portable.
- `ingestion/` — `DataSourceAdapter` interface with one real
  implementation (`ExcelUploadAdapter`, Apache POI) and two Phase-4 stubs
  (`InterviewNinjaAdapter`, `ZohoAdapter`) that throw
  `UnsupportedOperationException`. When live API access exists, implement
  those two classes — nothing else should need to change, that's the
  point of the interface.
- `persistence/` — JPA entities are intentionally denormalized (e.g.
  `InterviewEntity` stores panelist/skill/round as plain strings, not
  FKs) to match how the Excel source actually looks. `PanelistEntity` has
  a flat "current director" field rather than a history table — a v1
  simplification, noted in the architecture plan.
- `service/StatsService.java` — the single seam between persistence and
  the domain core. If you need to change how stats get computed for the
  API, this is usually the right layer, not the controllers.
- `api/` — plain REST controllers: `StatsController` (funnel/group-by
  view), `PendingController`, `UploadController`, `DirectorController`.
  Query params and request shapes are documented in `backend/README.md`.
- Flyway migration: `src/main/resources/db/migration/V1__init.sql`. Add a
  new `V2__...sql` for schema changes — don't edit `V1` once it's been
  run against any real database.
- Dev database is H2 in-memory (`application.yml`); nothing persists
  across restarts until that's pointed at Postgres.

Run it: `mvn spring-boot:run` (port 8080). Test everything: `mvn test`.
Run a single test class: `mvn test -Dtest=RoundDetectorTest`; a single
method: `mvn test -Dtest=RoundDetectorTest#methodName`.

## Frontend: frontend/

React 19 + TypeScript + Vite, using React Router. **This side was
rebuilt from scratch on the current branch** (`feature-panelytics-react-app-dev`)
and looks nothing like a typical "connect to backend with fixture
fallback" app yet — there is no `src/api/` directory, no fetch calls, and
no fixture-data fallback pattern currently in the code. Don't assume
those exist; check before referencing them.

Current actual structure:

- `src/routes/index.tsx` — the only router config; two routes, `/`
  (`HomePage`) and `/dashboard` (`DashboardPage`), wrapped in a shared
  `Navbar` from `src/features/navigation`.
- `src/pages/HomePage.tsx` — renders `Hero` from `src/features/landing`
  (marketing/landing content: `Hero`, `HeroVisual`, `RatioGuideModal`).
- `src/pages/DashboardPage.tsx` — the analytics dashboard UI. Currently
  renders entirely from a hardcoded `mockPanelStats` array in the file
  itself; Group By / Time Period controls and the "Live API Mode" vs.
  "Excel Upload" data-source toggle are all UI state only (`useState`),
  not wired to any backend call or real file parsing — the "Simulate API
  Error" button demonstrates the intended UX for the ingestion-mode
  switch, but it's a mock, not a live fallback.
- `src/features/navigation/` — `Navbar`, `ThemeToggle`.
- `src/providers/theme-provider.tsx` + `src/hooks/use-theme.ts` — light/dark
  theme context, persisted to `localStorage` under `panelytics-theme`.
- `src/components/ui/` — shared primitives (currently just `Button`).
- `src/styles/tokens.css` — design tokens (Wissen Navy `#1A2D58`, Orange
  `#FF7E3E`). Reuse these CSS variables rather than hardcoding colors.
- CSS Modules (`*.module.css`) are the styling convention throughout,
  colocated with their component.
- `recharts` and `ag-grid-react` are both in `package.json` but currently
  unused (no imports anywhere in `src/`) — don't assume a chart or grid
  component exists.

When wiring this dashboard to the real backend, the earlier convention
(a fetch client with a short timeout that falls back to fixture data, so
the UI stays demoable without the backend running) is a reasonable
pattern to reintroduce, but it does not currently exist in the code —
build it fresh rather than looking for it.

Run it: `npm install && npm run dev` (default port 5173, backend expected
at `http://localhost:8080` once wired — no `VITE_API_BASE` env wiring
exists yet). Build it: `npm run build` (`tsc -b && vite build`). Lint it:
`npm run lint` (oxlint). No test runner is configured (no Vitest/Jest) —
ask before assuming one exists.

## What's not built (by design)

Per the phased plan in `panelytics_production_architecture_plan.md`:

- **Phase 3** — monthly report generation (PDF/Excel), scheduled email to
  a distribution list, on-demand past-month download. No backend
  endpoint or frontend UI for this yet.
- **Phase 4** — live Interview Ninja (R1/R2) and Zoho (TechEd) API
  adapters. Stubbed as described above; Excel upload is the only working
  ingestion path on the backend today (and even that isn't yet wired to
  the current frontend — see above).
- **Phase 5** — auth (Azure AD/Entra ID), observability, CI/CD.

Don't build ahead into these phases unless explicitly asked — the plan
doc has the reasoning for the ordering.

## Conventions

- No linter/formatter config is enforced project-wide beyond
  `.oxlintrc.json` in the frontend (default Vite scaffold rules) and
  standard `mvn` conventions in the backend. Match existing style in the
  file you're editing rather than introducing a new convention.
- Comments in the backend domain layer that flag a deliberate design
  decision (search for "product decision" or "deliberately") are there
  because a past change was scoped narrowly on purpose — read them
  before "fixing" something nearby.
- This is an internal Wissen tool, not client-facing software — but it
  will eventually process real candidate/panelist data. Don't hardcode
  real names/emails into fixtures, migrations, or tests beyond what's
  already there for illustration.
