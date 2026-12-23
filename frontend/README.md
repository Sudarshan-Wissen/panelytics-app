# panelytics-frontend

React 19 + TypeScript + Vite (React Router 7) frontend for Panelytics. Every number on
screen comes from the backend API; the only calculation done here is the user's own custom
columns.

**Audience:** frontend engineers. The [master document](../README.md) lists every other
document. Product behaviour is defined in [docs/FUNCTIONAL_SPEC.md](../docs/FUNCTIONAL_SPEC.md);
what users see and do is described step by step in [docs/PROCESS_GUIDE.md](../docs/PROCESS_GUIDE.md).

## Run, build, lint

Node 20.19+ or 22.12+.

```bash
npm install
npm run dev      # http://localhost:5173; the backend must be running on :8080
npm run build    # tsc -b && vite build
npm run lint     # oxlint
```

Vite proxies `/api` and `/actuator` to `http://localhost:8080` ([vite.config.ts](vite.config.ts)),
so the app calls its own origin, as it does in production where Spring Boot serves the built
files. `VITE_API_BASE` points it at a backend on another origin, which must then be listed in
the backend's `PANELYTICS_CORS_ALLOWED_ORIGINS`.

There is **no fixture-data fallback**: a backend that isn't running shows as an error in the
UI. Under `mvn spring-boot:run` sign in as `admin` / `admin@panelytics`.

No test runner is configured (no Vitest or Jest). Changes are checked with `npm run build`,
`npm run lint` and by driving the app in a browser against the sample workbook.

## Structure

| Path | Responsibility |
|---|---|
| [src/routes/index.tsx](src/routes/index.tsx) | `/login` and `/register` (public); `/` and `/dashboard` behind `RequireAuth`, under the shared `Navbar` |
| [src/providers/](src/providers/) | `auth-provider.tsx` (session; a `401` returns to `/login`), `theme-provider.tsx` (light/dark, stored in `localStorage`) |
| [src/pages/DashboardPage.tsx](src/pages/DashboardPage.tsx) | Data source strip and upload, tabs, filters, KPI cards; owns custom columns and the two dialogs |
| [src/pages/ResultsGrid.tsx](src/pages/ResultsGrid.tsx) | Panel Stats grid (ag-Grid): columns and expansion per Group By, Panel Score popover, search, sort, paging, the header toolbar `TableToolActions`, `headerMinWidth` |
| [src/pages/RecruiterGrid.tsx](src/pages/RecruiterGrid.tsx), [RecruiterKpiCards.tsx](src/pages/RecruiterKpiCards.tsx) | Recruiter Stats tab; reuses the grid theme and helpers from `ResultsGrid.tsx` |
| [src/pages/PendingTable.tsx](src/pages/PendingTable.tsx) | Pending Candidates tab |
| [src/pages/LoginPage.tsx](src/pages/LoginPage.tsx), [RegisterPage.tsx](src/pages/RegisterPage.tsx), [HomePage.tsx](src/pages/HomePage.tsx) | Sign-in, self-registration, landing page |
| [src/features/landing/components/](src/features/landing/components/) | `Hero`, `HeroVisual`, the read-only `RatioGuideModal` and the `CustomColumnModal` builder |
| [src/features/navigation/](src/features/navigation/) | `Navbar`, `ThemeToggle` |
| [src/api/client.ts](src/api/client.ts), [src/api/types.ts](src/api/types.ts) | Fetch layer (session cookie, CSRF header, `ApiError`); `types.ts` mirrors the backend DTOs field for field |
| [src/utils/customRatio.ts](src/utils/customRatio.ts) | Custom column formula engine and the variables for each tab |
| [src/utils/columnInfo.ts](src/utils/columnInfo.ts) | Hover text for every column heading |
| [src/utils/dashboardShared.ts](src/utils/dashboardShared.ts) | Group By and Time Period vocabulary |
| [src/styles/tokens.css](src/styles/tokens.css) | Design tokens: Shadcn naming, Wissen navy `#1A2D58` and orange `#FF7E3E`, full dark theme |

Styling is CSS Modules next to each component, using only the tokens. State is local React
state; there is no state library.

## Rules worth knowing before a change

- **Don't compute metrics here.** Pass Rate, PRMedian, Deviation, Hit Ratio and the Panel
  Score come from the backend (`domain/PassRateBenchmark`, `domain/VerdictScorer`). Change a
  definition there, with its tests.
- **The Panel Score has no Good/OK/Bad label and no judgement colour** (product decision,
  16 Dec 2026). Don't reintroduce bands.
- **Keep `types.ts` in step with the Java DTOs** in `backend/.../api/dto/`.
- **A custom-column variable lives in three places** that must agree: `SAMPLE_VARS_BY_SCOPE`
  in `customRatio.ts`, `rowToFormulaVars` in the matching grid, and the variable table in
  `RatioGuideModal.tsx`.
- **A new column needs hover text** in `columnInfo.ts`; its width comes from
  `headerMinWidth(label)` so the heading is never cut off.
- **Live API mode** (the Live API / Excel switch) is the hook for API mode: it shows the
  planned panel but calls nothing yet. Keep it ([docs/ROADMAP.md](../docs/ROADMAP.md)).
- **No console logging in production.** Errors are shown to the user; any debug logging is
  gated behind `import.meta.env.DEV`.
- When a change alters what users see, update
  [docs/PROCESS_GUIDE.md](../docs/PROCESS_GUIDE.md) and, for behaviour,
  [docs/FUNCTIONAL_SPEC.md](../docs/FUNCTIONAL_SPEC.md).

## Not built yet

See [docs/ROADMAP.md](../docs/ROADMAP.md): report download and scheduled report emails
(phase 3), API mode with stored data (phase 4), Entra ID single sign-on (phase 5). Every
panelist shows as "Unassigned" in Director view until the director API exists.
