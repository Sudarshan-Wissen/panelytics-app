# Panelytics — Implementation Plan for the Functional Specification

> **Archived (23 Dec 2026).** Historical record; it does not describe the current product. See [README.md](README.md) for what replaced it.

**Source:** `docs/FUNCTIONAL_SPEC.md` ("Changes to build" table, items 1–16)
**Branch:** `feature-grid-ui-changes` (uncommitted until asked)
**Started:** 7 Oct 2026

Each step is small enough to verify on its own before the next one starts.
A step is done only when its verification passes; the result is recorded in
the Status column.

## Approach

The per-round benchmark (PRMedian) needs every panelist's Pass Rate per round,
whatever the active Group By. So PRMedian, deviation and the Verdict move from
`ResultsGrid.tsx` into the framework-free backend `domain/` package, where they
can be unit-tested and reused by the future monthly report. The frontend then
displays what the API returns instead of computing it.

## Baseline (before any change)

- Backend: `mvn test` — 37 tests, all passing.
- Frontend: `npm run build` succeeds. `npm run lint` reports warnings only, all
  from the built `dist/` bundle (pre-existing).

- `smoke/SmokeTest.java` does not compile: it builds `InterviewRow` with 10
  arguments, but an earlier commit added an 11th (`resultLabel`). Not caused by
  this plan; the JUnit suite covers the same rules.

## Steps

| # | Step | Spec items | Verification | Status |
|---|---|---|---|---|
| 1 | **Final outcome rules** — `FinalOutcomeResolver` / `FinalSelectSettings`: TechEd always final when present; R2 fallback off by default; R2 pass with no TechEd → Pending; remove the `techEdSelect` toggle. | 1, 2, 3 | Updated `FinalOutcomeResolverTest`; `mvn test` | ✅ 42/42 tests pass (5 new). `techEdSelect` also removed from `StatsController` so it compiles. |
| 2 | **Per-round counts** — extend `RoundBreakdown` with final Selected/Rejected/Pending among that round's passes and Cleared-next; build them in `StatsAggregator`. | 8, 11 (data) | New `StatsAggregatorTest` cases; `mvn test` | ✅ 43/43 pass. Domain fields renamed `passes`/`rejects`; wire format unchanged. |
| 3 | **PRMedian and deviation** — new `domain/PassRateBenchmark`: per-round median Pass Rate over panelists with ≥ 5 interviews in that round; per-round deviation; row deviation as the interview-weighted average. | 4, 5, 6 | New `PassRateBenchmarkTest` (odd/even counts, Low sample exclusion, worked example); `mvn test` | ✅ 52/52 pass (9 new). |
| 4 | **Hit Ratio and Verdict** — new `domain/VerdictScorer`: pending excluded by default; Calibration against PRMedian; Downstream round by round; 40/25/25/10; bands and Low sample gate. | 7, 8, 9 | New `VerdictScorerTest` incl. the spec's worked example (C = 76 Good, A = 56 OK); `mvn test` | ✅ 60/60 pass (8 new); worked example reproduced exactly. |
| 5 | **API wiring** — `StatsService` computes benchmark + verdict; DTOs carry pass rate, deviation, PRMedian, verdict per row and per round, panel counts; controller defaults (`r2Fallback=false`, `techEdSelect` removed); `/api/pending` gains panelist, skill, last round passed, days waiting. | 4–9, 12, 14 (API) | `mvn test`; run the app, upload the sample workbook, check `/api/stats` and `/api/pending` with curl | ✅ 60/60 pass. Sample workbook (3,048 rows): PRMedian per round matches an independent recompute (R1 41.7%, R2 41.5%, TechEd 42.9%); all 255 row deviations equal the weighted per-round values; Pending sorted by days waiting. Round DTO renamed to `passes`/`rejects`/`selected` (frontend updated in step 6). |
| 6 | **Frontend data layer** — `types.ts` / `client.ts` mirror the new DTOs; remove the client-side Selection Rate, SR Mean and Verdict maths; custom-formula variables (`PassRate`, `PRMedian`, `Deviation`, `Rejects`); include-pending toggle; time periods (Last 30 Days, Month, calendar Quarter, Custom). | 9, 13 | `npm run build`; `npm run lint` | ✅ Build and type-check clean; `oxlint src` clean. Also: upload response returns the file's date range so the period widens after an upload. |
| 7 | **Panelist view** — grid columns and Round breakdown columns as specified. | 10, 11 | `npm run build`; app run against the sample workbook | ✅ Headless Chrome against the sample workbook: grid headers and Round breakdown headers exactly as specified, period widens to the file's dates, no console errors. Column widths rebalanced after the first screenshot showed Verdict clipped. |
| 8 | **Skill, Round and Director views** — their own columns and expansions; Round grouped by round then skill; Director shows "Unassigned" until the director API exists. | 12, 16 (UI) | `npm run build`; app run | ✅ Each view's columns and expansion tables match the spec; rounds in pipeline order; no console errors. Fixed on the way: the Overall Hit Ratio card averaged row ratios and so changed with Group By (5.1% / 5.9% / 4.6%); now computed from totals and reads 4.6% in every view. |
| 9 | **Pending tab** | 14 | `npm run build`; app run | ✅ 907 pending candidates (matches the API), longest wait first, paginated, follows the Time Period filter; no console errors. |
| 10 | **Docs** — mark items done in the spec's "Changes to build" table; update `CLAUDE.md`, `backend/README.md`, `frontend/README.md`. | — | Review | ✅ Spec (live + repo copy) marks items 1–14 and 16 built; KPI Hit Ratio definition corrected. `CLAUDE.md`, both READMEs, PRD and design doc updated. |

## Findings during implementation

- **Sample data, R2 fallback off:** of all panelists' passes, only 11 resolve
  Selected (230 Rejected, 1,076 Pending), because the sample's TechEd sheet has
  very few selects. Most Hit Ratios are therefore 0 and the Verdict reads Bad
  for 87 panelists (Good 3, OK 2). With the fallback on: Good 20, OK 67, Bad 56.
  Expected under the agreed rules, but worth a product check before the
  Verdict is shown to panel leads.
- **TechEd PRMedian** in the sample comes from a single panelist with 5 or more
  TechEd interviews, because few TechEd rows can be attributed to a panelist.

## Not in this plan

API-mode ingestion (item 15: the weekly Interview Ninja email, the Zoho API,
the director API) waits on the three open decisions in the spec: mailbox
access, director API details, and the weekly report format. It becomes its
own plan once those are answered.

One piece has been built since, outside this plan: Excel Upload can take
TechEd decisions from Zoho Recruit instead of the TechEd sheet (the "Fetch
TechEd from Zoho" checkbox, sent as `techedFromZoho` on `POST /api/uploads`).
See `FUNCTIONAL_SPEC.md`, "TechEd from Zoho on Excel Upload", and
`backend/README.md`, "Zoho Recruit ingestion".

## Review

This plan and the code it produces are AI-assisted. A Wissen reviewer should
validate the changes, especially the business-rule steps (1–4), before they
are merged.
