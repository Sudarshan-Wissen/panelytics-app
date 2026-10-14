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

Opens on `http://localhost:5173` and calls the backend at
`http://localhost:8080`; override with a `.env.local` containing
`VITE_API_BASE=http://your-backend-host:8080`. The backend's CORS rule
allows `http://localhost:5173` only. There is no fixture-data fallback: a
backend that isn't running shows up as an `ApiError` in the UI.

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

Pass Rate, PRMedian, Deviation and the Verdict are computed by the backend
(`domain/PassRateBenchmark`, `domain/VerdictScorer`); the grid displays them
and does not recompute them.

## Not built yet

- API-mode ingestion (Phase 4) — the Live API Mode toggle is still a preview.
- Director mapping — every panelist shows as "Unassigned" until the director
  API exists.
- Monthly report download/email UI (Phase 3).
- Charts (Recharts is installed, unused).
- Auth / login (Phase 5).
