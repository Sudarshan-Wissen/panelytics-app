# Verdict table — implementation spec

> **Archived (23 Dec 2026).** Historical record; it does not describe the current product. See [README.md](README.md) for what replaced it.

> **Superseded for product decisions (7 Oct 2026).** `docs/FUNCTIONAL_SPEC.md`
> is now the source of truth. It settles the open items below: the
> benchmark is **Pass Rate** (not Selection Rate) compared with **PRMedian**,
> a true median per round that leaves out panelists under 5 interviews; the
> composite verdict stays (40/25/25/10, Good/OK/Bad, 5-interview Low sample
> gate) with Calibration against PRMedian and Downstream counted round by
> round; pending candidates are excluded from Hit Ratio by default. §0, §3,
> §4 and §8 below are kept as history. §5 (colour tokens and contrast) and
> §7 (mark specs) still apply.

Design canvas: "Panel Verdict Table Design" in Sudarshan's Claude artifacts
(4 artboards: Main table, Verdict popover, Edge cases, Design notes).

**Revised 2026-09-04, after reading the code in this clone
(`C:\Users\user\Claude_Projects\panelytics-app`, branch `feature-ui-sgarg`).**
The first version of this file was written against a different, older clone and
got three things wrong. Corrections are marked ❗ below. This is now the
authoritative version; the design canvas is older than this file wherever the
two disagree.

**Status: not approved for build.** `DashboardPage.tsx` already ships a working
version of most of this, and it does not agree with the design. §0 is the list
of conflicts to settle first. The weights and thresholds here are a proposal,
not a validated model — a verdict shown to panel leads should be reviewed by
someone who knows the bench before it drives a scheduling decision.

---

## 0. Reconciliation — what is already shipped

`frontend/src/pages/DashboardPage.tsx` already implements Selection rate, a
benchmark, deviation-from-benchmark, and an "Efficiency" band, wired to the real
API via `src/api/client.ts`. So this is **not** a greenfield build. Five
conflicts, each needing a decision:

| # | Shipped in `DashboardPage.tsx` | Design canvas / this spec | Decide |
|---|---|---|---|
| 1 | `selectionRatePct = selectedCount / interviews * 100` | `passes / interviews * 100` | which numerator |
| 2 | `getEfficiency()` — rule-based, 3 bands + 2 fallbacks, no score | 0–100 weighted composite, 4 bands | rules or score |
| 3 | Gate: `row.passes < 5` → "Low sample" | `interviews < 5` → "Insufficient" | which population |
| 4 | Labels: Very Good / Good / Needs Improvement / Low sample / Insufficient data | Good / OK / Bad / Insufficient | which vocabulary |
| 5 | Benchmark = `weightedAverage(...)`, named `srMedian` | true median | see §4 ❗ |

Where the two already agree, that's independent convergence and should be kept:
**deviation bands of ±10 and ±20 percentage points**, and **absolute** deviation
(an outlier in either direction is a signal) — the shipped
`absDeviation > 20` / `absDeviation <= 10` logic is exactly the design's intent.

The shipped code is also **better than the design in one place**: it separates
"Low sample" (`passes < 5`) from "Insufficient data" (`hitRatioPct === null`).
The design collapsed those into one grey chip. Keep the shipped distinction —
"we haven't seen enough" and "this can't be computed" are different messages.

### ❗ Correction 1 — Selection % is NOT `passRatePct`

The earlier version of this file said `AggregatedRow.passRatePct` already *is*
Selection %, so no new aggregation was needed. That is wrong, and the shipped
frontend already treats them as two different metrics:

- `passRatePct` (backend) = `passes / interviews` — **pass** rate at this round.
- `selectionRatePct` (frontend) = `selectedCount / interviews` — conversion all
  the way to a **final select**.

Both are exposed separately to custom formulas as `PassRate` and
`SelectionRate` (`rowToFormulaVars`), which is correct. The shipped
select-rate definition is the more useful one for judging a panelist and should
probably win — but note it compounds two things (this panelist's bar, and
everything downstream of them), whereas pass-rate isolates their own bar.
Whichever is chosen, the column label must say which, because "Selection %" is
ambiguous between them.

### ❗ Correction 2 — the React app is not a scaffold

The earlier version said `frontend/src/` was a bare Vite scaffold with no
components and no token file, and that React work started from scratch. Wrong
clone. See §6 for what actually exists.

---

## 1. Columns

Grain stays **one row per active Group By** — `groupBy` is already a request
parameter (`PANELIST | SKILL | ROUND | DIRECTOR`, defaulting to `panelist` in
the UI), and `StatsAggregator` already nulls the dimensions not grouped. The
design's "Panelist × Skill × Round" is one selection of that control, not a new
grain.

| Column | Source | Status |
|---|---|---|
| Selection % | `selectedCount / interviews` (or `passRatePct` — conflict 1) | **shipped** |
| Benchmark (median) | across the row set | **shipped, but see §4** |
| Deviation | `selectionRate − benchmark`, percentage points, signed | **shipped** |
| Verdict | rules today, composite proposed | **shipped as Efficiency** |
| Hit Ratio | `hitRatioPct` | shipped |
| Cleared next round (per-interview) | `clearedR2` / `clearedTechEd` | **not built** — §2 |

So the genuinely unbuilt part of this design is **§2, the row expansion**, plus
whichever of the §0 conflicts resolve in favour of a change.

---

## 2. Row expansion — the main unbuilt piece

Clicking a row lists the **individual interviews behind that one row**:
candidate, skill, round, interview date, outcome (Pass/Fail), and **whether that
candidate cleared the next gate**.

The next gate depends on the row's round, mirroring how `StatsAggregator`
already populates the funnel columns from `CandidateProfile`:

| Row round | "Cleared next" from | Header |
|---|---|---|
| R1 | `CandidateProfile.r2Outcome` (rolls up to `clearedR2`) | "Cleared R2" |
| R2 | `CandidateProfile.techEdOutcome` (rolls up to `clearedTechEd`) | "Cleared TechEd" |
| TechEd | final outcome (`FinalOutcomeResolver`) | "Offer" |

A candidate this panelist **rejected** has no next gate — render an em dash
(the `—` permanent-null convention, *not* the `…` pending convention).
The list must reconcile with its row: as many entries as `interviews`, as many
passes as `passes`, as many cleared as the funnel count.

**This needs an endpoint that does not exist.** Every current API response is
aggregated; nothing returns the underlying rows for one bucket. Either add a
drill-down endpoint (`GET /api/stats/rows?panelist=…&skill=…&round=…`) or have
`StatsController` optionally include them. Note `ExcelUploadStore` holds the
parsed rows in memory already, so the upload path can serve this without a
database round-trip; the DB path will need a repository query.

---

## 3. The verdict: rules vs. composite

**Shipped today** (`getEfficiency`, a pure function of `hitRatioPct` and
`absDeviation`):

```
passes < 5                        -> "Low sample"        (neutral)
hitRatioPct or deviation is null  -> "Insufficient data" (neutral)
hitRatio < 30  || absDev > 20     -> "Needs Improvement" (poor)
hitRatio >= 60 && absDev <= 10    -> "Very Good"         (good)
otherwise                         -> "Good"              (watch)
```

**Proposed instead** — a 0–100 weighted composite:

```
Composite = 0.40 x HitRatio + 0.25 x Calibration
          + 0.25 x DownstreamSurvival + 0.10 x SampleConfidence
```

| Term | Definition |
|---|---|
| HitRatio | `hitRatioPct` |
| Calibration | `max(0, 100 - abs(deviation) / benchmark * 100)`, absolute deviation |
| DownstreamSurvival | `100 * clearedNext / passes`, from `clearedR2`/`clearedTechEd` (§2) |
| SampleConfidence | `min(100, interviews / 10 * 100)` |

Bands 75–100 Good / 50–74 OK / 0–49 Bad, with the sample gate overriding.

**Honest trade-off.** The composite buys one sortable number and the
breakdown popover that shows its four inputs — a panelist can be told *why*.
It costs a set of weights nobody can defend from data yet, and it hides
compensation: a great hit ratio can mask bad calibration. The shipped rules are
transparent, need no weights, and already work. A middle option: keep the rules
as the label and add the four sub-scores in the popover as evidence, without
collapsing them into one number.

### Do NOT weight `downstreamRejectRatePct` alongside `hitRatioPct`

In `StatsAggregator` both fields share one denominator:

```java
Double downstreamPct = denom == 0 ? null : round1(100.0 * lossesForDenom / denom);
Double hitPct        = denom == 0 ? null : round1(100.0 * selected      / denom);
```

With pending excluded, `downstreamRejectRatePct == 100 - hitRatioPct` exactly —
the same measurement inverted. Weighting both puts 65% of the composite on one
number. That is why DownstreamSurvival above reads from the **funnel columns**,
which measure a different population: "survived the very next gate" rather than
"reached an offer". This is a property of the current code, not just the design.

---

## 4. ❗ The benchmark is a weighted mean, not a median

`DashboardPage.tsx` line ~303:

```ts
const srMedian = statsRows ? weightedAverage(statsRows, selectionRatePct) : null;
```

The variable, the `SRMedian` formula variable, the JSDoc ("SR Median
benchmark") and the column label all say *median*, but the value is an
**interview-weighted arithmetic mean**. Two consequences:

- **It is pulled by the outliers it exists to expose.** One panelist at 75%
  drags the benchmark up, shrinking everyone else's apparent deviation — the
  opposite of what a median is chosen for.
- **It is weighted by volume**, so high-throughput panelists effectively define
  the norm that low-throughput panelists are judged against.

Either rename it (`srMean` / "weighted average") or make it a real median. Not a
code change to make right now — but it must be settled before anyone acts on a
deviation number, and the design canvas assumes a true median throughout.

Related: the benchmark is computed over `statsRows`, i.e. the current API
response. Whether it should instead be bench-wide and stable is open question 3.
Compare `panel_hit_ratio_tool.html`, which does this in `getFilteredSorted()` —
one choke point shared by both the table render and the CSV export, so the two
can never disagree. Worth copying that property.

---

## 5. Colour tokens — against *this* repo's `tokens.css`

❗ `frontend/src/styles/tokens.css` has diverged from
`panel_hit_ratio_tool.html` and from `design.md`. **The design canvas was drawn
against the HTML tool's palette, so its hexes are not this app's hexes.** Use
the table below, not the canvas, for React work.

| Role | HTML tool / canvas | This app's `tokens.css` |
|---|---|---|
| good | `#1F9E86` teal | `#10B981` emerald |
| good-bg | `#E1F6F1` | `#ECFDF5` |
| poor | `#C1443B` brick | `#EF4444` red-500 |
| poor-bg | `#FBE8E6` | `#FEF2F2` |
| watch | `#BE3F00` | `#BE3F00` (unchanged) |
| watch-bg | `#FFEEE3` | `#FFF7ED` |
| neutral | `#4B5563` | `#64748B` |
| gray ramp | Bootstrap-ish | Tailwind slate |
| mono | Courier New | JetBrains Mono |

### Three naming footguns

Copying CSS from the canvas into a React component will silently break:

1. **`--muted` means the opposite thing.** In the HTML tool it is muted *text*
   (`#4B5563`). Here it is a muted *background* (`#F1F5F9`), and muted text is
   `--muted-foreground`. Canvas CSS using `color: var(--muted)` renders
   near-white text on white.
2. **`--accent` does not exist here.** The canvas uses it for navy (table
   border, header bar, bar fills). Here navy is `--primary` / `--ring`, and
   `--accent-color` is *orange* `#FF7E3E`.
3. This app follows Shadcn conventions (`--background`, `--foreground`,
   `--card`, `--primary`, `--destructive`) plus `--good/--watch/--poor/--neutral`
   triples with a `-border` each. New table CSS should use that vocabulary; the
   `-border` tokens exist and the canvas didn't use them — it should.

### Contrast: light theme needs two darkened twins

Measured (WCAG AA needs 4.5:1 for normal text):

| Pair | Ratio | |
|---|---|---|
| `--good` `#10B981` on `--good-bg` | **2.41:1** | fails badly |
| `--good` `#10B981` on `--card` | **2.54:1** | fails badly |
| `--poor` `#EF4444` on `--poor-bg` | **3.44:1** | large-text only |
| `--poor` `#EF4444` on `--card` | 3.76:1 | large-text only |
| `--neutral` `#64748B` on `--neutral-bg` | 4.34:1 | just under |
| `--watch` `#BE3F00` on `--watch-bg` | 5.07:1 | passes |

Emerald `#10B981` at 2.41:1 is the worst of these — a "Very Good" pill is
currently hard to read for anyone with reduced contrast sensitivity. Add text
twins, following the pattern `tokens.css` already uses for `--brand-orange`
(fill) vs `--brand-orange-text` (text):

```css
--good-text: #0F766E;  /* 5.20:1 on --good-bg, 5.47:1 on --card */
--poor-text: #B91C1C;  /* 5.91:1 on --poor-bg, 6.47:1 on --card */
```

Fills stay; only text and icon colour moves to the twins.

**The dark theme is already fine** — `#34D399` 7.20:1, `#FB923C` 6.35:1,
`#F87171` 5.36:1, `#94A3B8` 5.59:1 over the tinted card. No changes needed
there; the twins are light-theme only and should be defined so the dark block
overrides them back to the plain tokens.

### Shape, not just colour

`--watch` `#BE3F00` and `--poor` `#EF4444` sit close in hue, so every verdict
carries a **shape** as well as a colour — check (good), dash (middle), warning
triangle (poor), dashed question-circle (insufficient/low sample). Colour is
never the only channel. The canvas has the four icons drawn.

### ❗ The canvas is light-only

This app has a working light/dark toggle (`providers/theme-provider.tsx`,
persisted to `localStorage` as `panelytics-theme`). The design canvas has no
dark variant — the bad-row wash, threshold-bar band fills, popover ring and
skeleton shimmer all need dark values invented. Also unaccounted for in the
canvas: the display face `Outfit` loaded in `frontend/index.html`, which the
canvas doesn't use.

---

## 6. Surface-by-surface

### Frontend — `frontend/src/` (React 19 + TS + Vite, React Router 7)

❗ Not a scaffold. What exists:

```
api/client.ts, api/types.ts   fetch layer; types.ts mirrors AggregatedRowResponse
pages/DashboardPage.tsx       the table lives here — Selection %, benchmark,
                              deviation, getEfficiency, pagination (PAGE_SIZE 20),
                              Group By + period controls, API/Excel mode toggle
pages/HomePage.tsx            renders features/landing
routes/index.tsx              / and /dashboard, wrapped in Navbar
features/landing/             Hero, HeroVisual, RatioGuideModal
features/navigation/          Navbar, ThemeToggle
providers/theme-provider.tsx  light/dark, + hooks/use-theme.ts
components/ui/button.tsx      only shared primitive
utils/customRatio.ts          custom-formula engine, ported from the HTML tool
styles/tokens.css             see §5
```

Conventions to follow: **CSS Modules** (`*.module.css`) colocated with the
component; tokens from `tokens.css`, never hardcoded hexes.

So the work here is: extend `DashboardPage.tsx` (or extract the table into its
own component first — it is long), add the expansion from §2, and reconcile §0.
`types.ts` must be updated in lockstep with any DTO change — it documents itself
as mirroring the Java DTO.

`recharts` and `ag-grid-react` are both dependencies but **imported nowhere**.
Worth a deliberate decision: the design is a hand-built table, and adopting
ag-grid instead would replace most of it (and its own styling would have to be
re-themed onto these tokens). No test runner is configured.

### Backend — `backend/`

- `AggregatedRow` / `AggregatedRowResponse`: add `deviationFromBenchmarkPct`,
  and the verdict fields if the composite wins §0 conflict 2 (`verdictScore`
  Integer nullable, `verdictBand` String). Add `clearedNextCount` so the UI
  doesn't have to pick between `clearedR2`/`clearedTechEd` itself.
- Moving the verdict server-side is optional — it is currently a pure frontend
  function and works there. Server-side wins if the monthly report (Phase 3)
  must show the same verdict, since that path has no React.
- If it moves: new `domain/VerdictScorer.java`, pure, no Spring, testable like
  `ResultMapper`. It needs the benchmark, so its input is the full
  `List<AggregatedRow>`, not one row.
- Drill-down endpoint for §2.
- Tests: copy `StatsAggregatorTest`. Cover the sample gate, `passes == 0`, a
  TechEd row (no next round), and the exact band boundaries.
- **Not compiled with Maven yet** above `domain/` — see `CLAUDE.md`. Run
  `cd backend && mvn clean test` before trusting any of it.

### `panel_hit_ratio_tool.html`

The standalone prototype. `Selection_Ratio` there is `interviews / passes` —
the **reciprocal** of both definitions in §0 conflict 1, and now the odd one
out. If the tool is still used, align it and update `PANELYTICS_CONTEXT.md` §4,
which documents the reciprocal form. If it's reference-only, note it as
knowingly stale rather than maintaining three definitions.

### Zoho

Not in this clone — `ingestion/ZohoAdapter.java` is still the
`UnsupportedOperationException` stub, and there is no `ingestion/zoho/` package,
no `ZohoConfig`, no `ZohoSyncController`. An implementation was written in a
different clone and is being **redone from scratch here with Claude Code**, so
don't reference those class names as if they exist. Sandbox access is available
on a personal ID for integration testing; client id / secret / refresh token
belong in environment variables only — never committed, never pasted into chat.

---

## 7. Mark specs for the two in-cell bars

- **Hit Ratio / Efficiency bar** — 0–100 magnitude, so left-anchored fill:
  ~52×5px, `--primary` (navy), 4px rounded at the data end, square at the
  baseline, `--border-subtle` track.
- **Deviation** — signed, so a **diverging** mark centred on the benchmark:
  ~60×5px track, hairline `--brand-gray-3` centre line as the neutral midpoint,
  bar grows left below-benchmark and right above, fixed **±40 pt** half-range so
  rows stay comparable. Colour encodes magnitude (±10 / ±20 bands); the number
  itself stays in `--foreground` — a coloured mark beside neutral text, not
  coloured text.

A 0–100 fill would misstate a signed value; don't reuse the Hit Ratio bar here.

---

## 8. Open decisions

1. **The five §0 conflicts** — settle these before writing code, or the shipped
   behaviour and the design will keep diverging.
2. **Is the sample gate right, and on which population?** Shipped is
   `passes < 5`. At a fine grain (Panelist × Skill × Round) samples get thin
   fast: 5 Java R1, 2 Python R2, 1 Python TechEd yields two gated rows and one
   scoring "Very Good" on five interviews. Options: raise the gate; weaken
   confidence visibly on thin rows; or fall back to a coarser Group By when a
   row is under the gate.
3. **Benchmark scope** — filtered-response vs bench-wide, and within-skill vs
   across-skill. A Java panelist may legitimately run a different selection rate
   than a DevOps one; within-skill is fairer but shrinks the comparison group.
   Compounded by §4 (mean vs median).
4. **Which downstream event matters** — "cleared the immediately-next round"
   (§3), "rejected specifically at TechEd" (arguably the costliest calibration
   failure), or "reached offer". Must be a field ingestion actually produces
   per interview.
5. **Adjustable weights?** Only if the composite wins. Fixed weights keep
   verdicts comparable across the bench; adjustable means two people can see
   different verdicts for the same panelist.
