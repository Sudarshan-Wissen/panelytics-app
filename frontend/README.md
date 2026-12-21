# panelytics-frontend

React 19 + TypeScript + Vite (React Router 7) frontend for Panelytics. It is
wired to the Java backend: every number on screen comes from the API. The
product behaviour it implements is defined in `docs/FUNCTIONAL_SPEC.md`.

## What's verified (7 Oct 2026)

- `npm run build` (`tsc -b && vite build`) completes clean.
- `npx oxlint src` reports no findings. (`npm run lint` also scans the built
  `dist/` bundle and reports warnings there; they are not from `src/`.)
- Driven in headless Chrome against the backend with the sample workbook:
  upload, all four Group By views and their expansions, the Pending tab and
  the Time Period controls, with no console errors. See
  `docs/IMPLEMENTATION_PLAN.md` for what each step checked.

No test runner is configured (no Vitest or Jest).

## Running it

```bash
cd frontend
npm install
npm run dev
```

Opens on `http://localhost:5173`. Vite proxies `/api` and `/actuator` to the
backend at `http://localhost:8080` (`vite.config.ts`), so the app calls its
own origin, as it does in production, where Spring Boot serves the built
frontend. `VITE_API_BASE` overrides this for a backend on another origin;
that origin must then be listed in the backend's
`PANELYTICS_CORS_ALLOWED_ORIGINS`. There is no fixture-data fallback: a
backend that isn't running shows up as an `ApiError` in the UI.

Every page except `/login` needs a signed-in user. `src/providers/auth-provider.tsx`
checks the session on load, `src/features/auth/RequireAuth` redirects to
`/login` and back again afterwards, and any `401` from the API (an expired
session) returns the user to the login page with a notice.

## Structure

- `src/pages/DashboardPage.tsx` — upload, KPI cards, Group By, Time Period
  (Last 30 Days, Month, calendar Quarter, Custom), the "Include pending in
  Hit Ratio" toggle, and the Results / Pending candidates switch.
- `src/pages/ResultsGrid.tsx` — the ag-Grid results table. Each Group By view
  has its own columns and expansion:
  - Panelist → Round breakdown + interview list.
  - Skill → its panelists.
  - Round → its skills.
  - Director → its panelists.
- `src/pages/PendingTable.tsx` — the Pending tab.
- `src/api/client.ts`, `src/api/types.ts` — fetch layer; `types.ts` mirrors
  the backend DTOs field for field.
- `src/utils/dashboardShared.ts` — Group By and Time Period vocabulary.
- `src/utils/customRatio.ts` — the custom ratio formula engine and its
  variables (`PassRate`, `PRMedian`, `Deviation`, `HitRatio`, `Rejects`, …).
- `src/styles/tokens.css` — design tokens (Shadcn naming; see `CLAUDE.md`).

Pass Rate, PRMedian, Deviation and the Panel Score are computed by the backend
(`domain/PassRateBenchmark`, `domain/VerdictScorer`); the grid displays them
and does not recompute them.

## Not built yet

- API-mode ingestion (Phase 4) — the Live API Mode toggle is still a preview.
- Director mapping — every panelist shows as "Unassigned" until the director
  API exists.
- Monthly report download/email UI (Phase 3).
- Charts (Recharts is installed, unused).
- Azure AD / Entra ID SSO (Phase 5). The current login is username/password
  against the backend's `PANELYTICS_USERS`.
