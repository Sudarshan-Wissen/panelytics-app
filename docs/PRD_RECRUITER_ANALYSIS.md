# Panelytics — Recruiter Analysis PRD

**Status:** v1 built 14 Dec 2026 (R1-recruiter attribution); Final Status
grouping and the `Not Scheduled` rule added 15 Dec 2026. The 90-day recruiter
lock is planned for phase 2 (§5.4). Interviews per Hire and the 7-column grid
added 22 Dec 2026; the Ratio Guide / Custom column split 23 Dec 2026.
**Prepared:** 14 Dec 2026 · **Updated:** 23 Dec 2026
**Audience:** product owner, talent-acquisition leads, engineers
**Owner:** Sudarshan Garg
**Doc type:** Product requirements for one feature. The built rules are also
in `FUNCTIONAL_SPEC.md` ("Recruiter analysis"), which is their source of
truth.

Companion documents: [PRD_PANEL_ANALYTICS.md](PRD_PANEL_ANALYTICS.md) (panel analytics, the existing
product), [FUNCTIONAL_SPEC.md](FUNCTIONAL_SPEC.md) (outcome rules this feature reuses),
[TECHNICAL_DESIGN.md](TECHNICAL_DESIGN.md) (architecture and API reference),
[PROCESS_GUIDE.md](PROCESS_GUIDE.md#7-recruiter-stats) (how to use the tab).

---

## 1. Summary

Panelytics today answers "how are our interview **panels** performing?". This
feature adds a **Recruiter Stats** tab that answers "how is each **recruiter's**
pipeline performing?": how many interviews each recruiter's candidates had,
how many of their candidates cleared R1, R2 and TechEd, how many were finally
selected, how many are still in flight, and where most of their candidates
drop out.

It reuses the same data (the R1/R2 + TechEd workbook), the same outcome rules
(Selected, Rejected, Pending) and the same dashboard design as panel
analytics. **Panel analytics does not change in any way.** No panel number,
column, endpoint or rule is altered by this feature; a regression test checks
the panel output for the sample workbook against a snapshot taken before the
feature was built.

## 2. Problem

Each R1/R2 row in the workbook already records who scheduled the interview
(the `Scheduled By` column), but Panelytics ignored it. Talent leaders could
see which panels pass too few candidates, but not:

- which recruiters bring in candidates who clear the technical rounds, and
  which bring in candidates who mostly fail R1;
- how many interviews each recruiter's candidates go through;
- how many of a recruiter's candidates are stuck mid-pipeline (Pending).

That needed a manual pivot of the raw sheet.

## 3. Goals and non-goals

**Goals**

- One row per recruiter with funnel counts and conversion rates, for the
  selected time period.
- A drill-down from a recruiter to the candidates behind their numbers.
- A clear, single attribution rule (§5).
- The same look and behaviour as the existing Panel Stats and Pending Candidates tabs.

**Non-goals**

- Any change to panel analytics: its numbers, columns, rules or endpoints.
- A Verdict score, ranking or rating for recruiters. The tab shows funnel
  facts. A composite recruiter score needs its own product decision first.
- The 90-day recruiter lock (§5.4) and API ingestion (Interview Ninja and
  RecruitNinja APIs). Both are planned for phase 2. v1 works on Excel upload.
- Storing recruiter data in the database. Excel upload data stays in memory,
  as it does for panels.
- Recruiter-to-team or recruiter-to-manager rollups.

## 4. Users

| Persona | What they need |
|---|---|
| **Talent acquisition lead** | See each recruiter's funnel and conversion, spot who needs support (for example many R1 rejections), and see the candidates behind a number before talking to the recruiter. |
| **Senior management** | Compare recruiter pipelines over a month or quarter alongside the panel view. |
| **Recruiter** *(once role-based access exists, Phase 5)* | See their own pipeline and pending candidates. Until then, recruiters are not given access to this tab (§11). |

## 5. Attribution

### 5.1 Rule (v1)

**A candidate belongs to the recruiter tagged on their R1.** That recruiter is
credited with all of the candidate's interviews (R1, R2 and TechEd) and with
the candidate's final result. Product decision, 14 Dec 2026.

In detail:

1. The recruiter is the `Scheduled By` value on the candidate's **earliest
   R1 row** (by interview date; rows on the same date in sheet order). The
   real export's **"Not Scheduled"** placeholder counts as no value, not as a
   person named Not Scheduled.
2. If that cell is blank, the next R1 row with a value is used.
3. If the candidate has no R1 row at all — for example the R1 result was NA,
   which ingestion drops — the earliest R2 row with a value is used.
4. If there is still no value, or the column is missing, the candidate is
   **"Unassigned"**.
5. The recruiter is worked out from **all loaded data**, not just the selected
   period. A candidate whose R1 was in March and R2 in April still counts for
   their R1 recruiter in an April view.
6. Recruiter names are trimmed and grouped ignoring case and extra spaces
   ("Recruiter  A" and "recruiter a" are one recruiter). The first spelling
   seen is shown. Different names for the same person are not merged (§12).

TechEd rows carry no recruiter; they follow the candidate.

### 5.2 Period and outcomes

The selected time period filters interviews exactly as panel analytics does:
an interview counts when its date falls in the period, and undated rows are
left out. Each candidate's round results and final outcome are resolved from
their in-period interviews with the existing rules (`FUNCTIONAL_SPEC.md`,
Candidate profile and Final outcome), honouring the same `r2Fallback` and
`finalStatusJoined` settings.

So the candidates, Selected, Rejected and Pending counts on the Recruiter Stats tab
always add up to the same totals as panel analytics and the Pending tab for
the same period.

### 5.3 Recruiter mismatch

An interview in the period whose `Scheduled By` names someone other than the
candidate's recruiter is a **recruiter mismatch**. It is still credited to the
candidate's recruiter. Mismatches are counted per recruiter and flagged per
candidate in the row expansion, so data-entry differences are visible. In the
sample workbook, R2 is often scheduled by a different person from R1, so
mismatches are common there; they are informational, not errors.

### 5.4 Phase 2: the 90-day recruiter lock

Planned, not built. The TA business rule is that a candidate is locked to one
recruiter for 90 days from their first interview; an interview more than 90
days later can start a new period under a different recruiter. Building it
means grouping each candidate's interviews into 90-day windows, resolving
outcomes per window, and deciding the edge cases below. It is deferred to
phase 2 together with API ingestion.

| # | Case | Proposed rule |
|---|---|---|
| 1 | Interview exactly 90 days after the window start | Inside the window |
| 2 | A row inside a window names a different recruiter | Credited to the window's recruiter, counted as a mismatch |
| 3 | Window's first row has blank `Scheduled By` | First non-blank value in the window; otherwise "Unassigned" |
| 4 | A new window has the same recruiter as the previous one | Separate engagement |
| 5 | TechEd row | Goes to the window that covers its date, else the latest window started on or before it |
| 6 | Time period filter | Windows built from all data, then a window belongs to the period it starts in |

## 6. Metrics

All metrics are per recruiter, for the selected time period. Rates are
percentages rounded to one decimal place, matching panel analytics. A rate
with a zero denominator shows "—", not 0%.

| Metric | Definition |
|---|---|
| **Candidates** | Candidates credited to the recruiter with at least one interview in the period |
| **Interviews** | R1 + R2 + TechEd interviews of those candidates in the period, shown with the R1 / R2 / TechEd split. Rows excluded by the ingestion rules (NA results, "Scheduled" TechEd decisions) are not counted |
| **R1 Cleared** | Candidates whose R1 result is a pass. A candidate with several R1 rows fails R1 if any of them is a fail, as in panel analytics |
| **R1 Clear Rate** | R1 Cleared ÷ candidates with an R1 result |
| **R2 Cleared / R2 Clear Rate** | As R1, for R2 |
| **TechEd Selected / TechEd Clear Rate** | As R1, for the TechEd decision |
| **Selected / Rejected / Pending** | Final outcome of each candidate |
| **Conversion Rate** | Selected ÷ (Selected + Rejected), with Pending added to the denominator when "Include pending" is on |
| **Interviews per Hire** | Interviews ÷ Selected: the panel interviews the recruiter's candidates took in the period, rejected and pending candidates included, for each candidate finally Selected. A plain number rounded to one decimal place, not a percentage. "Include pending" does not change it. "—" when nobody was selected. It answers "whose candidates use the most panel time per hire". In a short period, candidates still in flight raise it, so compare recruiters over the same period. Added 22 Dec 2026 |
| **Final Status groups** | Every TechEd Final Status wording funnels into five counts: Joined; Dropped after select (`Select Drop`, `No Show`, `Offer Declined`); Document mismatch (`Documents Not Matched`); Rejected (`Teched Reject`, `CR1 Reject`); In progress (anything else non-blank, e.g. `Offer Extended`, `Client Feedback Awaited`). Keyword match, case-insensitive, so a new wording lands in In progress rather than disappearing. Scoped to this tab: panel analytics still reads Final Status only through the "Joined means Selected" rule |
| **Top drop-off** | The round (R1, R2 or TechEd) where most of the recruiter's Rejected candidates failed, using the same precedence as the final-outcome rules (TechEd, then R2, then R1). A tie goes to the earlier round. "—" when nothing was rejected |
| **Recruiter mismatches** | Interviews in the period scheduled by someone other than the candidate's recruiter (§5.3) |

R1, R2 and TechEd clear rates are **per candidate**, unlike panel Pass Rate,
which is per interview. A recruiter's question is "how many of my candidates
got through", not "how many interviews passed".

### 6.1 Worked example

Two recruiters, synthetic data, all dates in 2026. "A" and "B" are recruiter
names; C1–C5 are candidates. This example is a backend unit test
(`RecruiterStatsAggregatorTest`).

| Candidate | Rows (date, round, result, Scheduled By) | Recruiter and outcome (all time) |
|---|---|---|
| C1 | 1 Jan R1 pass (A); 10 Jan R2 pass (A); TechEd Select dated 20 Jan | A. Selected |
| C2 | 5 Jan R1 pass (A); 15 Jan R2 reject (**B**) | A (the R2 row is a mismatch). Rejected at R2 |
| C3 | 2 Feb R1 reject (A) | A. Rejected at R1 |
| C4 | 1 Mar R1 pass (A) | A. Pending (awaiting R2) |
| C5 | 1 Jan R1 reject (B); 15 Apr R1 pass (A); 20 Apr R2 pass (A) | B, from the earliest R1 (both April rows are mismatches). R1 folds to a fail; R2 pass with no TechEd → Pending |

**All time:**

| Metric | A | B |
|---|---|---|
| Candidates | 4 (C1–C4) | 1 (C5) |
| Interviews | 7 (R1 4, R2 2, TechEd 1) | 3 (R1 2, R2 1) |
| R1 Clear Rate | 3 ÷ 4 = 75.0% | 0 ÷ 1 = 0.0% |
| R2 Clear Rate | 1 ÷ 2 = 50.0% | 1 ÷ 1 = 100.0% |
| TechEd Clear Rate | 1 ÷ 1 = 100.0% | — |
| Selected / Rejected / Pending | 1 / 2 / 1 | 0 / 0 / 1 |
| Conversion Rate (pending excluded) | 1 ÷ 3 = 33.3% | — (nothing resolved) |
| Conversion Rate (pending included) | 1 ÷ 4 = 25.0% | 0 ÷ 1 = 0.0% |
| Interviews per Hire | 7 ÷ 1 = 7.0 | — (nobody selected) |
| Top drop-off | R1 (C3 at R1 and C2 at R2 tie; the earlier round wins) | — |
| Recruiter mismatches | 1 (C2's R2 row) | 2 (C5's April rows) |

**Q1 2026 (Jan–Mar):** A is unchanged. B has C5 with only the 1 Jan R1 reject:
1 candidate, 1 interview, Rejected at R1, Conversion 0.0%, no mismatches.

**Q2 2026 (Apr–Jun):** only C5's April rows are in the period. C5 still
belongs to B, because the recruiter comes from all data: 1 candidate, 2
interviews, R1 and R2 both 100.0%, Pending, 2 mismatches. A has no candidates
in Q2.

## 7. Dashboard behaviour

The Recruiter Stats tab follows the existing dashboard design: same page, filter
bar, KPI card style, tab control, grid styling (the Panel Stats grid's theme),
row expansion, light and dark themes, and colour tokens. Nothing on the
Panel Stats or Pending Candidates tabs changes.

### 7.1 Placement and controls

- A tab, **Recruiter Stats**, in the existing tab control. The tabs read, in
  order: **Panel Stats**, **Recruiter Stats**, **Pending Candidates**.
- **Time Period** and **Include pending** apply to the Recruiter Stats tab. On this
  tab the checkbox reads "Include pending in Conversion Rate".
- **Group By** does not apply to the Recruiter Stats tab and is hidden while it is
  active.
- **Search** filters by recruiter name.
- The tab loads its data only when it is opened, and reloads after an upload,
  a period change or an Include pending change.

### 7.2 KPI cards

While the Recruiter Stats tab is active, the KPI strip shows recruiter cards in the
same card style. The panel KPI cards are unchanged on the other tabs.

| Card | Value |
|---|---|
| Recruiters | Number of named recruiters, with "Plus N unassigned candidates" when there are any |
| Candidates | Total candidates |
| Interviews | Total interviews, with "R1 x · R2 y · TechEd z" and, on a second line, "N per hire overall" (total interviews ÷ total Selected, not an average of the rows) |
| Overall Conversion Rate | Total Selected ÷ total resolved (pending added when the toggle is on), with "X of Y selected" |

No Strong / Watch / Miscalibrated label: those bands were set for panel Hit
Ratio and have not been agreed for recruiters.

### 7.3 Grid

One row per recruiter, sorted by Candidates (most first) by default.
"Unassigned" is always shown last, including when the user sorts by a column.

| Column | Shows |
|---|---|
| Recruiter | Name as written in `Scheduled By` |
| Candidates | Candidates credited to the recruiter |
| Interviews | Total interviews; the R1/R2/TechEd split on hover |
| R1 Clear Rate | "x of y" on hover |
| Conversion Rate | As defined in §6; "x of y selected · n rejected · n pending" on hover |
| Interviews per Hire | As defined in §6; "interviews ÷ selected" on hover |
| Top Drop-off | R1, R2, TechEd or —; rejections per round on hover |

All columns sort, and blank values always sort last. Every heading shows its definition
on hover.

Until 22 Dec 2026 the grid also had R2 Clear Rate, TechEd Clear Rate, Selected and Pending
columns. They were taken out because eleven columns did not fit a normal desktop width. Their
numbers are all still on screen: each round's clear rate in the funnel breakdown (§7.4),
Selected and Pending in the Final row and on the Conversion Rate hover. A user who wants one
back as a column can add it as a custom ratio (`R2ClearRate`, `Selected`, `Pending`).

### 7.4 Row expansion

Expanding a recruiter shows two parts, in the same full-width expansion style
as the panel Round breakdown:

1. **Funnel breakdown**

   | Stage | Candidates | Cleared | Rejected | Clear Rate |
   |---|---|---|---|---|
   | R1 | … | … | … | … |
   | R2 | … | … | … | … |
   | TechEd | … | … | … | … |
   | Final | Resolved candidates | Selected | Rejected | Conversion Rate |

   Below the table: Pending count, whichever of the five Final Status groups
   are non-zero, and recruiter mismatches when there are any. When the data
   carries no Final Status at all, the line says so instead.

2. **Candidate list**, fetched when the row is expanded, most recent interview
   first: Candidate (name and email), Skill, Interviews, Last interview, R1 /
   R2 / TechEd results, Final outcome (with the reason on hover), and a
   "Recruiter mismatch" flag.

## 8. API

New endpoints. Existing endpoints are untouched.

| Endpoint | Parameters | Returns |
|---|---|---|
| `GET /api/recruiters/stats` | `period` or `from`/`to`, `includePending`, `r2Fallback`, `finalStatusJoined` (same meanings and defaults as `/api/stats`) | One row per recruiter with every metric in §6 |
| `GET /api/recruiters/candidates` | `recruiter` (required; a row's `recruiter` value, matched ignoring case, or "Unassigned") plus `period` or `from`/`to`, `r2Fallback`, `finalStatusJoined` | The candidates behind one recruiter row |

Both need a signed-in session, like every `/api/**` endpoint. Bad input
(unparseable dates, an unknown period, a missing `recruiter`) gives a 400.

## 9. Data source

| Source | Field | Use |
|---|---|---|
| R1/R2 sheet | `Scheduled By` | Recruiter for that row. Matched by header text ignoring case, so column order does not matter. Trimmed; blank, or the export's `Not Scheduled`, means none |
| TechEd sheet or Zoho | — | No recruiter field. TechEd rows follow the candidate's recruiter |

If the `Scheduled By` column is missing, the upload still succeeds, panel
analytics is unaffected, and every candidate is "Unassigned".

## 10. Acceptance criteria

1. Panel analytics output (`/api/stats` for every Group By, `/api/stats/rows`,
   `/api/pending`) for the sample workbook is identical before and after this
   feature (`PanelStatsRegressionTest`, against a snapshot recorded before any
   code change), and every existing backend test passes unchanged.
2. The worked example in §6.1 produces exactly the numbers shown, for all
   time, Q1 and Q2 (`RecruiterStatsAggregatorTest`).
3. Unit tests cover: the earliest R1 winning over a later R1 listed first;
   blank `Scheduled By` falling back to the next R1, then R2, then
   Unassigned; a candidate with TechEd only; case-insensitive grouping;
   Joined / Offer Declined; `r2Fallback` and `finalStatusJoined`; an empty
   dataset; `Scheduled By` present, blank and missing at ingestion; the
   recruiter coming from an R1 outside the period; recruiter totals matching
   panel totals for the same period.
4. The Recruiter Stats tab renders with the sample workbook, in light and dark
   themes, with the same visual design as the Panel Stats tab.
5. `mvn clean test` passes in `backend/`; `npm run build` and `npm run lint`
   pass in `frontend/`.

## 11. Risks

- **These numbers judge people.** Recruiter metrics will shape how management
  sees individual recruiters, and they depend on judgment calls (the R1 rule,
  whether pending counts against conversion). A qualified Wissen reviewer,
  ideally with the TA lead, should validate the rules and check the numbers
  against a hand count before the tab is shown to senior management.
- **R1 attribution can credit the wrong person** for candidates who return
  much later under a different recruiter. The 90-day lock (§5.4) addresses
  this in phase 2.
- **Conversion depends on candidate supply, not only recruiter effort.** A
  recruiter assigned to a hard-to-fill skill will convert less. Readers should
  compare recruiters within the same skill mix. A per-skill split is a
  candidate for a later version.
- **Free-text recruiter names.** `Scheduled By` is typed text, so one person
  can appear under two spellings (for example "Talent Ops - X" and "X"). v1
  shows names as written, merging only case and spacing differences.
- **Visibility.** Until role-based access exists, every signed-in user can see
  every recruiter's numbers. Do not open the tab to recruiters themselves
  before then.
- **Data governance.** Recruiter names and candidate emails are personal data;
  the same data-governance caveats as panel analytics apply
  (`PRD_PANEL_ANALYTICS.md` §11).

## 12. Open decisions

| # | Question | Proposed default | Owner |
|---|---|---|---|
| 1 | Confirm the 90-day lock edge cases in §5.4 before phase 2 | As written | TA lead |
| 2 | Should a candidate with no R1 fall back to their R2's `Scheduled By` (§5.1 step 3), or be Unassigned? | Fall back to R2 (built) | TA lead |
| 3 | Should interviews that were scheduled but not held (NA results, no-shows) be counted for recruiters? Panel analytics excludes them at ingestion | Not in v1. Revisit as a "Not held" count, which needs ingestion to keep those rows without affecting panel stats | TA lead |
| 4 | Should different spellings of one recruiter's name be merged (an alias list)? | Not in v1; show names as written | TA lead |
| 5 | Should recruiters get a composite score like the panel Verdict? | No. Facts only until the metrics have been in use for a while | Product owner |
| 6 | Which roles may see the Recruiter Stats tab once role-based access exists? | TA leads and senior management; recruiters see only their own row | Product owner, IT |

This document was drafted with AI help from the code and the team's stated
rules; a Wissen reviewer should validate it before it is shared.
