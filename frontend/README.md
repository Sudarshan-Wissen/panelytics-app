# panelytics-frontend

React 19 + TypeScript + Vite frontend for Panelytics, implementing the UI
side of Phase 0–2 of `panelytics_production_architecture_plan.md`: Group
By Panelist/Skill/Round/Director, the YTD/QTD/YTY period selector, and the
Pending-interviews view with the include-in-calculation checkbox. Visual
language (colors, type, card hierarchy) is ported from `design.md` and the
original `panel_hit_ratio_tool.html`.

## What's verified

Unlike the backend's Spring/POI layers, everything this frontend depends
on (React, Vite, Recharts) is installable in this sandbox via npm, so
there's no excuse for "written but not run" here:

- `npm install` — 0 vulnerabilities.
- `npm run build` — `tsc -b && vite build` completes clean, production
  bundle emitted to `dist/` (~204 kB JS / 64 kB gzipped).
- `npm run dev` — dev server verified with a real headless-browser
  screenshot of both the Dashboard tab (grouped table, KPI cards, signal
  badges all rendering against fixture data) and the Pending tab (checkbox
  + candidate list). No console errors.

Recharts is installed but not yet wired into a chart component — the
current build is table-and-card only, matching what `ResultsTable.tsx` /
`SummaryCards.tsx` render today.

## Running it

```bash
cd panelytics-frontend
npm install
npm run dev
```

Opens on `http://localhost:5173` (or the next free port). By default it
tries the Java backend at `http://localhost:8080`; override with a
`.env.local` containing `VITE_API_BASE=http://your-backend-host:8080`.

## Fixture-data fallback

`src/api/client.ts` gives every fetch a 3-second timeout. If the backend
isn't running — which is the common case while the backend's Spring/POI
layers are still unverified — it falls back to `src/api/fixtures.ts`
automatically, and the UI shows an orange `DemoBanner` explaining that
what's on screen is demo data, not a live upload. This means the frontend
is fully clickable and demoable **before** the backend ever runs a
successful `mvn spring-boot:run`, which is exactly the point of building
it this way: the two halves don't block each other.

The fixture dataset mirrors the scenario used in the backend's smoke test
and JUnit tests (Alice Sharma / Bob Iyer + two extra panelists with an
all-Pending group), so numbers should match once the real backend serves
the same shape of data.

## Structure

- `src/styles/tokens.css` — design tokens ported from `design.md` (Wissen
  Navy / Orange, semantic good/watch/poor colors, radius scale).
- `src/api/` — `types.ts` (mirrors backend DTOs), `fixtures.ts` (demo
  data), `client.ts` (fetch + fallback).
- `src/components/` — `DemoBanner`, `SummaryCards`, `GroupBySelector`,
  `PeriodSelector`, `ResultsTable`, `PendingPanel`.
- `src/App.tsx` — tab navigation (Dashboard / Pending / Directors) and
  data wiring.

## Not built yet

- The Directors tab is a placeholder (`DirectorsAdminStub` in `App.tsx`)
  pointing at `GET/POST /api/directors/mapping` on the backend — real
  admin UI for the Panel → Director mapping table is a Phase 2 follow-up
  once that endpoint is confirmed working end-to-end.
- Monthly report download/email UI — Phase 3, no backend endpoint yet either.
- Any chart visualization (Recharts is installed, unused).
- Auth / login screen — Phase 5.

## Next concrete step

1. Point `VITE_API_BASE` at a running `panelytics-backend` once `mvn
   clean test` has been verified there, and confirm the real numbers match
   the fixture-data shape (same field names, same null-handling for
   ungrouped funnel columns).
2. Wire the Directors tab to `/api/directors/mapping` for real create/edit,
   not just a stub message.
3. Add a Recharts trend view (e.g. hit ratio by month) once Phase 3
   monthly reports exist to chart against.
