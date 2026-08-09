# CLAUDE.md

Guidance for Claude Code when working in this repository. This is
`panelytics-app` — the Java/Spring Boot + React rebuild of Panelytics, an
internal Wissen tool that analyses interview-panel performance (hit
ratios, funnel drop-off, panel-to-director rollups) so senior management
can see which panels/skills need attention.

## Repo layout

```
panelytics-app/
├── panelytics-backend/    Java 21 + Spring Boot 3, Maven build
├── panelytics-frontend/   React 19 + TypeScript, Vite build
└── smoke/SmokeTest.java   Dependency-free smoke test (see below)
```

There is no root build file tying the two together — treat them as two
independent projects you `cd` into. If you open this folder as a single
VS Code / Claude Code workspace, most edits will be scoped to one side or
the other; say which one you mean when giving instructions that could
apply to both (e.g. "add a test" — backend or frontend?).

Read `panelytics-backend/README.md` and `panelytics-frontend/README.md`
before making non-trivial changes to either — they document what's
verified vs. not, and the concrete "next step" for each side. The parent
folder (one level up from here) also has `panelytics_production_architecture_plan.md`
(the full phased plan this app implements), `design.md` (visual design
tokens), and `PANELYTICS_CONTEXT.md` (original tool's domain context) —
worth reading if a task touches visual design or business rules and the
answer isn't obvious from the code.

## Where this app came from

This codebase was generated from an earlier single-file HTML/JS tool
(`panel_hit_ratio_tool.html`, in the parent folder) that already had all
the domain logic working, just not production-shaped. The Java domain
layer here is a deliberate **port**, not a lift-and-shift — same rules,
idiomatic Java. One rule was deliberately changed in the port (see
`FinalOutcomeResolver.java`): an R1-pass candidate with no R2/TechEd data
now resolves to `PENDING` instead of silently reading as `REJECTED`. A
second, adjacent edge case (TechEd data exists but the "use TechEd"
setting is toggled off, and there's no R2 data either) was **deliberately
left as-is** — it's flagged in a code comment as a product decision to
revisit, not something to "fix" opportunistically.

## First thing to do here

This app was built in a sandboxed environment with **no route to Maven
Central** (confirmed via a direct 403 from `repo.maven.apache.org`), so
only the dependency-free `domain/` package of the backend was ever
actually compiled and run there — via plain `javac`/`java`, not Maven,
covered by a 22-assertion smoke test (`smoke/SmokeTest.java`, all
passing). Everything else in the backend — ingestion (Apache POI),
persistence (Spring Data JPA), the service layer, and the REST
controllers — is written and reviewed but **has never been compiled with
Maven**, only read for correctness.

You (running with real internet access) can close that gap. The first
useful thing to do in this repo is:

```bash
cd panelytics-backend
mvn clean test
```

If that fails, it's most likely a missing import, a Spring annotation
typo, or a POI API mismatch — not a business-logic bug, since the logic
itself was already verified independently. Fix compile errors there
before trusting anything above the `domain/` package.

## Backend: panelytics-backend/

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
- `api/` — plain REST controllers, see the endpoint table in
  `panelytics-backend/README.md`.
- Flyway migration: `src/main/resources/db/migration/V1__init.sql`. Add a
  new `V2__...sql` for schema changes — don't edit `V1` once it's been
  run against any real database.
- Dev database is H2 in-memory (`application.yml`); nothing persists
  across restarts until that's pointed at Postgres.

Run it: `mvn spring-boot:run` (port 8080). Test it: `mvn test`.

## Frontend: panelytics-frontend/

React 19 + TypeScript + Vite. Verified in the sandbox that built it
(`npm run build` and a real dev-server screenshot both succeeded) — this
side has no excuse to be unverified, since npm was reachable.

- `src/api/client.ts` — every API call has a 3-second timeout and falls
  back to `src/api/fixtures.ts` on any failure, so the UI is fully
  demoable without the backend running. `DemoBanner` shows whenever
  fixture data is in use. Keep this fallback working — it's what lets
  frontend and backend be developed independently.
- `src/api/types.ts` — must stay in sync with the backend's
  `api/dto/*.java` classes by hand; there's no shared schema/codegen yet.
  If you change a DTO field on one side, grep for it on the other.
- `src/components/` — one component per concern (`SummaryCards`,
  `GroupBySelector`, `PeriodSelector`, `ResultsTable`, `PendingPanel`,
  `DemoBanner`). `ResultsTable` dynamically shows/hides the
  Panelist/Skill/Round/Director columns based on which are non-null in
  the response — don't hardcode columns.
- `src/styles/tokens.css` — design tokens ported from `design.md` (Wissen
  Navy `#1A2D58`, Orange `#FF7E3E`). Reuse these CSS variables rather than
  hardcoding colors; the original HTML tool's visual language is
  intentionally preserved here.
- Recharts is installed but unused — no chart component exists yet.
- The "Directors" tab (`DirectorsAdminStub` in `App.tsx`) is a
  placeholder, not wired to a real form.

Run it: `npm install && npm run dev` (default port 5173, backend expected
at `http://localhost:8080` unless `VITE_API_BASE` is set — see
`.env.example`). Build it: `npm run build`. No test runner is configured
yet (no Vitest/Jest set up) — ask before assuming one exists.

## What's not built (by design)

Per the phased plan in `panelytics_production_architecture_plan.md`:

- **Phase 3** — monthly report generation (PDF/Excel), scheduled email to
  a distribution list, on-demand past-month download. No backend
  endpoint or frontend UI for this yet.
- **Phase 4** — live Interview Ninja (R1/R2) and Zoho (TechEd) API
  adapters. Stubbed as described above; Excel upload is the only working
  ingestion path today.
- **Phase 5** — auth (Azure AD/Entra ID), observability, CI/CD.

Don't build ahead into these phases unless explicitly asked — the plan
doc has the reasoning for the ordering.

## Conventions

- No linter/formatter config is enforced project-wide yet beyond
  `.oxlintrc.json` in the frontend (default Vite scaffold rules) and
  standard `mvn` conventions in the backend. Match existing style in the
  file you're editing rather than introducing a new convention.
- Comments in the domain layer that flag a deliberate design decision
  (search for "product decision" or "deliberately") are there because a
  past change was scoped narrowly on purpose — read them before "fixing"
  something nearby.
- This is an internal Wissen tool, not client-facing software — but it
  will eventually process real candidate/panelist data. Don't hardcode
  real names/emails into fixtures, migrations, or tests beyond what's
  already there for illustration.
