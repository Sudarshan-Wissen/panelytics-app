# Panelytics — Functional Specification

Oct 7, 2026 · Sudarshan Garg · **Updated:** 23 Dec 2026

**Audience:** product owner, reviewers and engineers. The source of truth for product behaviour. Start at the [master document](../README.md) for the document map; [PROCESS_GUIDE.md](PROCESS_GUIDE.md) explains the same features as step-by-step instructions for users.

Live version: [Panelytics — Functional Specification](https://claude.ai/code/artifact/6bbec02d-d732-4bfd-9448-995c6f444b8a). This file is a copy of it; if the two differ, the live version wins.

## Purpose and audience

Panelytics shows senior management which interview panels and skills need attention. It does this by turning raw R1, R2 and TechEd interview records into pass rates, hit ratios, funnel counts and a per-row Panel Score.

It is an internal Wissen tool. Its readers are delivery and talent leaders, panel coordinators and directors who look after a group of panelists.

It supports three decisions:

- **Calibration.** Is a panelist passing candidates that later fail downstream, or rejecting far more than their peers?
- **Capacity.** Which skills and rounds lose the most candidates, and where should panel time go?
- **Rollup.** How does each director's bench of panelists perform as a group?

This document describes the **target behaviour** of Panelytics. Where it differs from the current build, the change is listed under Known gaps and open product decisions.

## Data sources and ingestion

Panelytics has two ways to bring data in: **Excel Upload**, which works today, and **API mode**, which is planned. Both feed the same rules and the same dashboard.

| Mode | Status | What it does |
| --- | --- | --- |
| Excel Upload | Working | The user drops a .xlsx file and names its two sheets (defaults `R1_R2` and `TechEd`). The backend parses it and holds the rows in memory. Nothing is written to the database. A new upload replaces the previous one. TechEd decisions come from the TechEd sheet, or from Zoho when the user ticks "Fetch TechEd from Zoho" (see below). |
| API mode | To build | Data arrives on its own from the sources below and is stored, so history builds up over time. |

### TechEd from Zoho on Excel Upload

Next to the TechEd sheet name, the upload screen has a **Fetch TechEd from Zoho** checkbox, off by default. When it is on:

- The TechEd sheet is not read. Instead, every candidate email on the R1/R2 sheet is looked up in Zoho Recruit's Applications search, using the `Email`, `Application_Status` and `Status_Updated_Time` fields.
- Emails are matched lowercased and trimmed. A candidate can have several applications; each becomes its own TechEd row, and conflicting decisions are flagged as for the sheet.
- `Application_Status` is mapped with the same TechEd decision rule as the sheet (contains SELECT is a pass; REJECT, KG or KNOWLEDGE is a fail; anything else is skipped).
- The row's date is `Status_Updated_Time`, or empty when Zoho has none. Skill and TechEd panelist come from the candidate's R1/R2 rows, exactly as for the sheet.
- A candidate Zoho has no decision for gets no TechEd row and stays Pending.
- If Zoho cannot be reached, rejects the credentials or returns an error, the upload fails and the dashboard shows the reason.
- Final Status is not fetched from Zoho, so the "Joined" final-outcome rule never applies to Zoho-sourced TechEd rows.

The data stays in memory like any upload; nothing is stored.

### API mode sources

| Data | Source | How it arrives |
| --- | --- | --- |
| R1 and R2 interviews | Interview Ninja weekly report | Interview Ninja emails a weekly Excel report to a distribution list, and a dedicated Panelytics mailbox is on that list. Panelytics picks up each new email, takes the attached Excel file and ingests it using the same R1/R2 column rules as Excel Upload. |
| TechEd decisions | Zoho | Pulled through the Zoho Recruit Applications API. The lookup already works for Excel Upload (below); a scheduled pull that stores TechEd history is still Phase 4. |
| Panelist-to-director mapping | Director API | Gives each panelist's current director. Details of this API have not been received yet. |

### Weekly report handling

- Each report contains only that week's interviews, so Panelytics **adds** its rows to the stored history.
- A row already stored (same candidate, interviewer, round and interview date) is skipped. Receiving the same report twice therefore changes nothing.
- The ingestion log records each report's email date, file name, rows added and rows skipped.
- R1 and R2 figures can be up to a week old. A missed or late report leaves a gap until it arrives; see Open decisions.

How Panelytics will connect to the mailbox has not been decided yet; see Open decisions.

### Expected workbook columns

Columns are matched by header text, so their order does not matter.

| Sheet | Column | Used for |
| --- | --- | --- |
| R1/R2 | Interviewer | Panelist (an email in the real export; the display name is derived from it) |
| R1/R2 | Scheduled By | The recruiter for recruiter analysis. "Not Scheduled" means none |
| R1/R2 | Candidate | Candidate email, the key that joins rounds together |
| R1/R2 | Interview Set Name | Round and skill, e.g. "R1 Java Revamped" |
| R1/R2 | Result | Pass or fail outcome |
| R1/R2 | Teched | The panelist who ran this candidate's TechEd round |
| R1/R2 | Interview | Interview date |
| TechEd | CandidateEmail | Join key back to R1/R2 |
| TechEd | TechED Decision | Pass or fail outcome |
| TechEd | Candidate Name | Display name |
| TechEd | Final Status | "Joined" marks a final select |
| TechEd | Profile Shared Date | Date used for TechEd rows |

### Rows that are skipped

- R1/R2 rows with no candidate or no interviewer.
- R1/R2 rows whose set name has no recognisable round marker.
- Results of NA or any value not listed under Core domain rules, and TechEd decisions such as "Scheduled". These are treated as if the interview never happened.
- When a time period is selected, rows with no interview date.

TechEd rows have no interviewer column of their own. They take the panelist from the R1/R2 sheet's `Teched` column and the skill from the candidate's R1/R2 rows. If no panelist is found, the row is credited to "Unassigned TechEd panelist" and flagged.

## Core domain rules

Every metric is built from three facts per interview: its round, its pass or fail, and the candidate's final outcome. These rules live in the backend `domain/` package and have no framework dependencies.

### Round detection

The round comes from the Interview Set Name and is case-insensitive. TechEd is checked first, then R2, then R1, so a TechEd set that also mentions "R2" is never read as R2.

| Round | Matches |
| --- | --- |
| TechEd | "teched" anywhere |
| R2 | R2, R-2, Round 2, 2nd Round, Second Round |
| R1 | R1, R-1, Round 1, 1st Round, First Round |

The skill is the set name with the round marker removed from either end. For example, "R1 Java Revamped" becomes "Java Revamped". A blank skill is shown as "Unspecified".

### Pass and fail mapping

| Source | Pass | Fail | Excluded |
| --- | --- | --- | --- |
| R1/R2 Result (exact match) | HIRE, MUST\_HIRE | REJECT, KNOWLEDGE\_GAP | NA, blank, anything else |
| TechEd Decision (contains) | contains SELECT | contains REJECT, KG or KNOWLEDGE | Scheduled, blank, anything else |

The finer label (for example MUST\_HIRE as opposed to HIRE) is kept for the per-round breakdown in the grid. The ratios only use pass or fail.

### Candidate profile

All rows for one candidate email are folded into one outcome per round. If any row for a round is a fail, the candidate failed that round, even when another row says pass. Two different TechEd decisions for one candidate are flagged as a conflict.

### Final outcome

Each candidate resolves to Selected, Rejected or Pending. The first rule that applies wins:

1. Final Status contains "Joined" → **Selected**.
2. A TechEd decision exists → TechEd is final: Selected if it passed, otherwise **Rejected**. This applies whether or not R2 data exists. A candidate with a TechEd result but no R2 record still resolves on TechEd.
3. R2 fallback (**off by default**): if switched on and there is no TechEd decision, the R2 result is final.
4. R2 failed → **Rejected**.
5. R2 passed, no TechEd decision yet → **Pending** (awaiting TechEd).
6. R1 failed → **Rejected**.
7. R1 passed, no R2 or TechEd yet → **Pending**.
8. No round data → **Pending**.

With the R2 fallback off, a pass in R2 is not treated as a final select. The candidate stays Pending until TechEd decides. The "Joined" rule can be switched off with the `finalStatusJoined` flag, and the TechEd rule is always on.

Rules 5 and 7 keep in-flight candidates from being counted as rejections.

### Next gate (row expansion)

For each interview in an expanded row, the grid shows whether the candidate cleared the next gate.

| Interview round | Next gate | Shown as |
| --- | --- | --- |
| R1 | R2 outcome | Cleared, Rejected, or … if R2 has not happened |
| R2 | TechEd outcome | Cleared, Rejected, or … |
| TechEd | Final outcome | Offered, No offer, or … |
| Any round the panelist failed | None | — (the candidate never advanced) |

## Ratios and metrics

The main question Panelytics answers is **how many candidates each panel passes, compared with its peers**. A panel that rejects 9 of 10 candidates (10% Pass Rate) while most panels reject about 5 of 10 (50%) is likely turning away good candidates. Pass Rate, PRMedian and Deviation exist to make that gap visible.

Each grid row is one bucket of interviews for the active Group By. Every ratio below is computed per row from that row's counts, and percentages are rounded to one decimal place.

### Base counts per row

| Count | Definition |
| --- | --- |
| Interviews | Interviews in the row that were not excluded |
| Passes | Interviews in the row that the panelist passed. A candidate passed twice by the same panelist counts twice. |
| Rejects | Interviews minus Passes |
| Selected, Rejected, Pending | Final outcomes of the candidates behind the row's **passes** |
| Cleared R2, Cleared TechEd | Of the row's passes, how many candidates passed the next round |

Selected, Rejected and Pending only count candidates this panelist passed. A candidate the panelist rejected is counted as a reject, not as a final outcome for that panelist.

### Pass Rate

Share of interviews that the panelist passed, at their own round. This is the panelist's own bar, with nothing downstream mixed in.

```latex
\text{Pass Rate} = \frac{\text{Passes}}{\text{Interviews}} \times 100
```

### PRMedian (benchmark)

The benchmark is the **median** Pass Rate of all panelists **in the same round**, across all skills, for the selected period. There is one PRMedian for R1, one for R2 and one for TechEd. Rounds are kept apart because R1 normally passes far more candidates than TechEd, and mixing them would make TechEd panelists look harsh.

To compute it, take each panelist's Pass Rate in that round, sort them, and take the middle value. With an even count, take the average of the two middle values. Panelists with fewer than 5 interviews in that round (Low sample) are left out, so a panelist with 2 interviews at 0% or 100% cannot pull the benchmark.

A median is used rather than a mean so that one very strict or very lenient panel does not move the benchmark, and high-volume panels do not set the norm for everyone else.

**On screen** (16 Dec 2026): the three round benchmarks are shown on a compact strip directly above the results table, on every Group By view of the Panel Stats tab and nowhere else (the Recruiter Stats and Pending tabs have no Deviation to read against it) — "PRMedian benchmark · R1 69.6% · R2 73.7% · TechEd 71.4%". Before that the number appeared only in a tooltip two levels deep, so a reader seeing "−41.0 pp" had no way to tell whether the panel had been measured against 30% or 70%. The strip carries the numbers only; the rule behind them is on its hover text and in the Ratio Guide rather than repeated as a paragraph on the page. The Deviation cell's own hover text now also names the benchmark and the row's own Pass Rate.

### Deviation from PRMedian

How far a panelist's Pass Rate in a round sits from that round's PRMedian, in percentage points.

```latex
\text{Deviation}_{round} = \text{Pass Rate}_{round} - \text{PRMedian}_{round}
```

A panelist who takes more than one round has a deviation for each round, and these are shown in the Round breakdown. Their main row shows the interview-weighted average of those per-round deviations:

```latex
\text{Deviation}_{row} = \frac{\sum_{r} \text{Deviation}_r \times \text{Interviews}_r}{\sum_{r} \text{Interviews}_r}
```

Rounds where the panelist is Low sample still count towards their own row deviation. They are only left out of the median itself.

A large negative value means the panel rejects far more than its peers and may be losing good candidates. A large positive value means it passes far more, and its Hit Ratio shows whether those passes hold up downstream.

### Hit Ratio

Of the candidates this panelist passed, the share that ended in a final select.

```latex
\text{Hit Ratio} = \frac{\text{Selected}}{\text{Selected} + \text{Rejected} + [\text{Pending}]} \times 100
```

Pending candidates are **excluded by default**, so in-flight candidates are not counted as losses. A dashboard toggle, "Include pending in Hit Ratio", adds them to the denominator as not selected; with it on, Hit Ratio becomes Selected ÷ Passes.

Together, Pass Rate and Hit Ratio tell the full story. A low Pass Rate with a high Hit Ratio is a strict panel whose passes are sound. A high Pass Rate with a low Hit Ratio is a lenient panel whose passes fail later.

### Downstream Reject Rate

Of this panelist's passes, the share later rejected. It always equals 100 − Hit Ratio, and it is available to custom formulas but not shown as a column.

### Dashboard KPI cards

| Card | Value | Label rule |
| --- | --- | --- |
| Total Interviews | Sum of Interviews over all rows | — |
| Overall Pass Rate | Total Passes ÷ Total Interviews | Shows "X of Y passed" |
| Overall Hit Ratio | Total Selected ÷ total resolved passes (pending added when the toggle is on), so it reads the same in every Group By view | Shows "X selected of Y resolved". No Strong / Watch label, in line with the Panel Score having none |
| Panelists, Skills, Rounds or Directors | Number of rows | — |

### Worked example

Five R1 panelists, each with at least 5 R1 interviews, have R1 Pass Rates of 10%, 40%, 50%, 55% and 60%. The R1 PRMedian is the middle value, **50%**.

| Panelist | Interviews | Passes | Pass Rate | Deviation | Reading |
| --- | --- | --- | --- | --- | --- |
| A | 10 | 1 | 10% | −40 pp | Rejects 9 of 10 while peers reject about 5: review this panel |
| B | 10 | 4 | 40% | −10 pp | Slightly stricter than peers |
| C | 12 | 6 | 50% | 0 pp | At the benchmark |

For panelist C, whose 6 passes resolved to 3 Selected, 2 Rejected and 1 Pending, Hit Ratio is 3 ÷ 6 = 50% with pending included, or 3 ÷ 5 = 60% with pending excluded.

## Panel Score

Each row gets a Panel Score: a 0–100 composite, shown as the number and nothing else.

**The score carries no label** (product decision, 16 Dec 2026). The earlier Good / OK / Bad bands are gone from the UI and from the API, and so is the green / amber / red colouring that carried the same judgement by another route. The app reports what a panel's numbers are; it does not tell anyone whether a panel is good. The column reads **Panel Score**, the cell shows the figure, and the popover shows the four inputs behind it.

What survives is a statement about the *data*, not the panel: rows under 5 interviews are marked **low sample** next to the score, and rows the score cannot be computed for read **Not scored**. The score replaced the earlier rule-based Efficiency bands (Very Good, Good, Needs Improvement), which are no longer in the code.

### Composite score

```latex
\text{Score} = \operatorname{round}\big(0.40\,\text{HitRatio} + 0.25\,\text{Calibration} + 0.25\,\text{Downstream} + 0.10\,\text{Sample}\big)
```

Each input is on a 0–100 scale.

| Input | Weight | Definition | Measures |
| --- | --- | --- | --- |
| Hit Ratio | 40% | The row's Hit Ratio, as defined above | Whether passes turn into final selects |
| Calibration | 25% | max(0, 100 − \|Deviation\| ÷ PRMedian × 100), using the row's deviation and its interview-weighted PRMedian across the rounds it covers | How close the Pass Rate is to peers in the same round. Rejecting far more and passing far more than peers both lower it. |
| Downstream | 25% | min(100, Cleared next ÷ Passes × 100) | Whether this panelist's passes survive the very next gate |
| Sample | 10% | min(100, Interviews ÷ 10 × 100) | Interview volume; full marks at 10 interviews or more |

Hit Ratio has the highest weight on purpose. A panel that passes more than its peers is penalised through Calibration, but only lightly unless its passes then fail downstream, which Hit Ratio and Downstream capture.

"Cleared next" is counted round by round over the row's passes, then summed:

- An R1 pass counts if the candidate passed R2.
- An R2 pass counts if the candidate passed TechEd.
- A TechEd pass counts if the candidate was finally Selected.

This keeps Downstream about the very next gate, so it measures something different from Hit Ratio, which looks at the final outcome.

### Score status

The API returns a `status` alongside the score. It reports how much data the score rests on, and never ranks the panel:

| Condition | `status` | What the cell shows |
| --- | --- | --- |
| Interviews < 5 | `LOW_SAMPLE` | The score, with "low sample" beside it; the popover repeats the warning |
| Hit Ratio, Calibration or Downstream cannot be computed | `INSUFFICIENT_DATA` | "Not scored" |
| Otherwise | `SCORED` | The score |

An input cannot be computed when the row has no passes, no final outcomes, or a PRMedian of 0.

Clicking a Panel Score opens a popover with the score on a 0 / 50 / 75 / 100 track and a bar for each of the four inputs. Sorting the Panel Score column sorts by score, with blank scores always last.

### Where colour is allowed

The **Panel Score cell stays neutral**: a tinted chip in the table would grade the panel at a glance, which is the thing removing the band was for.

Colour lives inside the breakdown popover, which a reader opens one row at a time. The score ring and each input bar are tinted by where that value falls on the 0 / 50 / 75 / 100 scale, so you can see which input is moving the score. No words accompany the colour.

The **Deviation from PRMedian bar keeps its original colouring** by magnitude (within ±10 pp good, within ±20 pp watch, beyond that poor). A neutral version and a navy/orange diverging version were both tried on 16 Dec 2026 and the original read better, so it stands on the user's call. Pass / Fail marks on an individual interview inside a row expansion also keep their colour: those report what happened in one interview, not a view of the panel.

The four input labels in the popover are kept short enough to stay on one line at its 280px width — "Hit Ratio (40%)", "PRMedian Calibration (25%)", "Cleared next round (25%)", "Sample size (10%)" — with the full definition on hover and in the Ratio Guide.

### The reading

The popover closes with a short plain-language **Reading** of the row (16 Dec 2026), in place of the note that used to explain the weighting. It is assembled from three sentences, in this order:

| Part | Drawn from | Wording |
| --- | --- | --- |
| How the bar compares | Deviation | Within ±5 pp "about the same rate as its peers"; ±5 to ±20 pp "slightly fewer / slightly more"; beyond ±20 pp "far fewer / far more" |
| Whether the passes hold up | Hit Ratio | ≥ 65% "most … are selected in the end"; 40–64% "about half"; < 40% "few". With no resolved outcomes it says so instead, and distinguishes a panel that passed nobody from one whose passes are all still pending |
| Where they are lost | Cleared next round vs Hit Ratio | Only when the two disagree by 25 points or more: "they mostly clear the next round, so they are being lost later" or "the next round is where most of them are lost" |

A closing line names what is worth raising: both when the panel is far from its peers *and* its passes are falling away, one or the other when only one holds, and nothing at all when neither does. Under 5 interviews it adds that the reading is provisional.

Three rules govern the wording, and a change to `panelReading` in `ResultsGrid.tsx` should keep them:

1. **It is built from Deviation, Hit Ratio and cleared-next-round, never from the Panel Score itself.** Those three are plain arithmetic over the row's own interviews; the composite's weights have never been checked against hiring outcomes.
2. **Every sentence is an observation about the numbers, and the closing line asks for a conversation, not an action.** The app does not decide anything about a panel.
3. **No pronouns for the panelist.** The row is "this panel"; a name does not tell you anyone's pronouns.

### Worked example (continued)

Panelist C from the ratios example takes R1 only: 12 interviews, 6 passes, Pass Rate 50%, against an R1 PRMedian of 50%, so Deviation is 0 pp. Of the 6 candidates C passed, 4 passed R2. Their final outcomes are 3 Selected, 2 Rejected and 1 Pending, with pending excluded.

| Input | Calculation | Value | Weighted |
| --- | --- | --- | --- |
| Hit Ratio | 3 ÷ (3 + 2) | 60 | 24.0 |
| Calibration | 100 − (0 ÷ 50 × 100) | 100 | 25.0 |
| Downstream | 4 ÷ 6 × 100 | 66.7 | 16.7 |
| Sample | 12 ÷ 10, capped at 100 | 100 | 10.0 |
| **Score** | | | **76** |

Panelist A (10% against the same 50% median, Deviation −40 pp) scores 100 − (40 ÷ 50 × 100) = 20 on Calibration. With everything else equal to C, that takes 20 points off, and A's score drops to 56. A's Hit Ratio and Downstream then decide whether A falls further.

The weights are a proposal from the early results-table design ([archive/VERDICT\_TABLE\_SPEC.md](archive/VERDICT_TABLE_SPEC.md) §3) and have not been validated against hiring outcomes. That is part of why the score is reported without a label: it is a summary of four numbers, and someone who knows the bench should read it alongside those four before it drives a scheduling or feedback decision.

## Custom ratio formulas

Users can add their own ratio columns by giving each one a name, an arithmetic formula, a number of decimals and a suffix. These columns are computed in the browser from the row's values, and they sort like any other column.

**The Ratio Guide is read-only; columns are built from a separate Custom column button** (23 Dec 2026). The table header holds, left to right: the search box, **Ratio Guide** (outlined; formulas and the variable list, nothing editable) and **Custom column** (filled, the header's one action; it shows a count once columns exist). The builder lists the columns already added with a remove button, offers each variable as a chip that inserts it at the cursor, and previews the formula on the same sample values the validator uses. Each dialog links to the other ("Add a custom column" at the foot of the guide, "What does each variable mean?" in the builder), swapping one for the other rather than stacking them. Both close on Escape. On a phone the search box and the two buttons each take the full width.

**Panel Stats and Recruiter Stats each have their own Ratio Guide and their own columns** (16 Dec 2026). Both buttons sit in the header of both tables and open the dialog for whichever tab is showing. Columns are kept per tab rather than shared, because the two tables expose different variables: a formula written against `Passes` and `PRMedian` has nothing to read on a recruiter row. A formula is validated against the sample values for its own tab, so a recruiter formula is not rejected for naming a variable that only Panel Stats has.

### Panel Stats variables

| Variable | Value per row |
| --- | --- |
| Interviews | Interviews |
| Passes | Passes |
| Rejects | Interviews − Passes |
| ClearedR2, ClearedTechEd | Funnel counts (blank where a round does not apply) |
| Selected, Rejected, Pending | Final outcome counts |
| PassRate | Pass Rate % |
| PRMedian | The current PRMedian benchmark % |
| Deviation | Pass Rate − PRMedian, in percentage points |
| HitRatio | Hit Ratio % |
| DownstreamRejectRate | Downstream Reject Rate % |

Example: `Rejects / Interviews * 100` gives a Reject Rate, and `PassRate / PRMedian` shows how many times the benchmark a panel passes (0.2 means it passes a fifth as many as a typical panel).

A formula is accepted only if it passes three checks:

1. It uses only numbers, variable names, arithmetic and comparison operators, brackets, and `?:`.
2. It contains none of the blocked words, such as `window`, `eval`, `constructor` or `=>`.
3. It evaluates to a finite number against sample values.

If a formula uses a variable that is blank for a row, such as ClearedR2 when Round is not grouped, the cell shows a placeholder. The blank is not treated as 0.

### Recruiter Stats variables

| Variable | Value per row |
| --- | --- |
| Candidates | Candidates credited to this recruiter in the period |
| Interviews | All their interviews; R1Interviews, R2Interviews, TechEdInterviews for the split |
| R1Candidates, R2Candidates, TechEdCandidates | Candidates with a result in that round |
| R1Cleared, R2Cleared, TechEdSelected | Of those, how many passed |
| R1ClearRate, R2ClearRate, TechEdClearRate | The clear rates, as numbers (blank when nobody reached the round) |
| Selected, Rejected, Pending | Final outcome counts |
| ConversionRate | Conversion Rate % (blank when nothing has resolved) |
| InterviewsPerHire | Interviews ÷ Selected (blank when nobody was selected) |
| Joined, DroppedAfterSelect, DocumentMismatch, StatusRejected, InProgress | The five Final Status group counts |
| RejectedAtR1, RejectedAtR2, RejectedAtTechEd | Rejected candidates by the round whose fail decided it |
| Mismatches | Interviews scheduled by someone other than the candidate's recruiter |

Example: `Selected / Candidates * 100` gives an end-to-end yield per recruiter, which is stricter than Conversion Rate because it keeps pending candidates in the denominator.

## Dashboard behaviour

The dashboard at `/dashboard` has a filter bar, four KPI cards and a results grid. Each Group By option answers a different question, so each has its own rows, columns and expansion.

Every column heading on every tab, including the tables inside row expansions and the Pending tab, shows a one-line definition on hover (22 Dec 2026). The wording lives in one place in the frontend (`utils/columnInfo.ts`), so a heading reads the same in every table that shows it. Column widths are worked out from their heading, so no heading is cut off at a normal desktop width (1366px and up).

### Controls

| Control | Options | Effect |
| --- | --- | --- |
| Group By | Panelist (default), Skill, Round, Director | Picks one of the four views below |
| Time Period | Last 30 Days (default), Month, Quarter, Custom range | Month is a calendar-month picker. Quarter is a calendar quarter (Q1 = Jan–Mar). Custom range takes a from and a to date. After a new Excel upload the period widens to cover the file's dates, so the data is not hidden. |
| Include pending in Hit Ratio | Off (default) or On | When on, pending candidates count as not selected in Hit Ratio and in the Panel Score |
| Search | Free text | Filters the visible rows. It does not change PRMedian, which is always computed over all panelists in each round for the selected period. |

### Group By Panelist

**Question:** how is each panel performing against its peers? One row per panelist.

| Column | Shows |
| --- | --- |
| Panelist | Name, derived from the panelist's email |
| Skills | Skills the panelist interviewed for |
| Rounds | Rounds the panelist took, such as "R1, TechEd" |
| Interviews | Interview count |
| Pass Rate | Passes ÷ Interviews |
| Deviation from PRMedian | Pass Rate − PRMedian, signed, in pp |
| Selected | Final selects among the panelist's passes |
| Hit Ratio | Selected ÷ the panelist's resolved passes |
| Panel Score | The 0–100 score, or "Not scored"; "low sample" beside it under 5 interviews |

Expanding a row shows the **Round breakdown**, one line per round the panelist took:

| Round | Interviews | Pass | Reject | Pass Rate | Deviation from PRMedian | Selected |
| --- | --- | --- | --- | --- | --- | --- |
| R1, R2 or TechEd | Count at this round | Passes | Rejects | Pass ÷ Interviews | This round's Pass Rate − this round's PRMedian | Final selects among this round's passes |

The Deviation column shows the per-round values behind the weighted Deviation on the panelist's main row.

Below it, the interview list shows each interview with candidate, skill, round, date, outcome and the next-gate status.

### Group By Skill

**Question:** do we have enough panels for each skill, and is interviewing for it going smoothly? One row per skill.

| Column | Shows |
| --- | --- |
| Skill | Skill name |
| Panels | Number of distinct panelists who interviewed for this skill |
| Interviews | Interview count |
| Interviews per Panel | Interviews ÷ Panels: the load on each panel |
| Pass Rate | Passes ÷ Interviews for the skill |
| Selected | Final selects |
| Hit Ratio | Selected ÷ resolved passes |

Expanding a skill lists its panelists with Interviews, Pass Rate, Deviation from PRMedian, Hit Ratio and Panel Score. A high Interviews per Panel figure, or a skill that depends on one or two panels, suggests adding panels for it.

### Group By Round

**Question:** how many candidates pass each round overall, and for each skill within it? Rows are grouped by Round, with one sub-row per skill.

| Round / Skill | Interviews | Pass | Reject | Pass Rate | Selected |
| --- | --- | --- | --- | --- | --- |
| R1 (all skills) | Total | Total | Total | Overall | Total |
|  Java | Count | Passes | Rejects | Pass ÷ Interviews | Final selects |
|  Python | … | … | … | … | … |
| R2 (all skills) | … | … | … | … | … |
| TechEd (all skills) | … | … | … | … | … |

The round rows give the overall funnel: how many interviews each round takes and how many candidates pass it. The skill sub-rows show which skills pass well below or above the round's overall Pass Rate.

### Group By Director

**Question:** how is each director's bench of panels performing? One row per director.

| Column | Shows |
| --- | --- |
| Director | Director name |
| Panels | Number of panelists under this director |
| Panels by skill | Panel count per skill, for example "Java 4 · Python 2 · DevOps 1" |
| Interviews | Interview count across the director's panels |
| Pass Rate | Passes ÷ Interviews |
| Hit Ratio | Selected ÷ resolved passes |

Expanding a director lists each of their panelists with Skills, Interviews, Pass Rate, Deviation from PRMedian, Hit Ratio and Panel Score.

The mapping from panelist to director comes from the director API, whose details are still awaited. Until that API exists, every panelist rolls up under "Unassigned" in both Excel and API mode. Excel uploads do not carry a director mapping.

### Pending tab

A separate Pending tab lists every candidate whose final outcome is still Pending, so in-flight candidates can be followed up.

| Column | Shows |
| --- | --- |
| Candidate | Name and email |
| Skill | Skill interviewed for |
| Last round passed | R1 or R2 |
| Panelist | Who passed them in that round |
| Days waiting | Days since that interview |
| Reason | For example "R1 Select — awaiting R2" or "R2 Select — awaiting TechEd" |

It follows the same Time Period filter and sorts by Days waiting, longest first. The backend already has `GET /api/pending`.

## Recruiter analysis

The Recruiter Stats tab shows each recruiter's hiring funnel. It was added on 14 Dec 2026 and does not change any panel rule, number or view; the full requirements are in docs/PRD\_RECRUITER\_ANALYSIS.md.

### Attribution

A candidate belongs to the recruiter in the R1/R2 sheet's `Scheduled By` column on their **earliest R1 row**. That recruiter is credited with all the candidate's interviews (R1, R2 and TechEd) and the candidate's final outcome.

- Blank on that row: the next R1 row with a value. No R1 row at all: the earliest R2 row with a value. Nothing: "Unassigned". A missing column makes every candidate Unassigned and does not fail the upload.
- The export writes **"Not Scheduled"** where no recruiter scheduled the interview. That reads as blank, not as a person, so the candidate still takes the recruiter named on another of their rows.
- The recruiter is worked out from all loaded data, so a candidate keeps their R1 recruiter in a period that does not contain the R1.
- Names are trimmed and grouped ignoring case and extra spaces; the first spelling seen is shown.
- An interview scheduled by someone other than the candidate's recruiter is a **recruiter mismatch**. It still counts for the candidate's recruiter and is flagged in the row expansion.
- The 90-day recruiter lock (a candidate can move to a new recruiter after 90 days) is planned for phase 2.

### Period and outcomes

Interviews are filtered by the selected period exactly as for panels, and undated rows are left out. Round results and final outcomes use the Candidate profile and Final outcome rules above on the candidate's in-period interviews, with the same R2 fallback and Joined settings. Candidates, Selected, Rejected and Pending therefore add up to the same totals as the panel view and the Pending tab.

### Metrics per recruiter

| Metric | Definition |
| --- | --- |
| Candidates | Candidates credited to the recruiter with an interview in the period |
| Interviews | Their R1, R2 and TechEd interviews in the period |
| R1, R2, TechEd Clear Rate | Candidates who passed that round ÷ candidates with a result in that round. Per candidate, not per interview |
| Selected, Rejected, Pending | Final outcomes |
| Conversion Rate | Selected ÷ (Selected + Rejected), plus Pending when "Include pending" is on |
| Interviews per Hire | Interviews ÷ Selected: the panel interviews the recruiter's candidates took in the period, rejected and pending candidates included, for each candidate finally Selected. A plain number, not a percentage; "Include pending" does not change it; "—" when nobody was selected. Added 22 Dec 2026 |
| Final Status groups | Every TechEd "Final Status" wording funnels into five counts — see below |
| Top drop-off | The round where most Rejected candidates failed (TechEd, then R2, then R1, as in Final outcome); ties go to the earlier round |

Rates are rounded to one decimal place and show "—" when their denominator is zero.

### Final Status groups

The source sheet carries many wordings, and more will appear over time. Recruiter analysis funnels them into five groups by keyword, ignoring case; anything unrecognised falls into "In progress" rather than being dropped. This grouping is used **only** on the Recruiter Stats tab — panel analytics still reads Final Status through the unchanged "contains Joined means Selected" rule.

| Group | Matches | Wordings seen so far |
| --- | --- | --- |
| Joined | contains "joined" | Joined |
| Dropped after select | contains "drop", "no show" or "declined" | Select Drop, No Show, Offer Declined |
| Document mismatch | contains "document" | Documents Not Matched |
| Rejected | contains "reject" | Teched Reject, TechEd Reject, CR1 Reject |
| In progress | anything else that is not blank | Offer Extended, Client Feedback Awaited, Position went on Hold |

A row with no Final Status counts in none of them. When no loaded TechEd row carries a Final Status at all — TechEd from Zoho, or a sheet without the column — the five counts are all zero and the tab says so, rather than implying nothing happened.

### Recruiter Stats tab

The second of the three tabs (Panel Stats, Recruiter Stats, Pending Candidates). Group By is hidden on this tab; Time Period and Include pending apply. The KPI cards show Recruiters, Candidates, Interviews (with the R1 / R2 / TechEd split and the overall Interviews per Hire, total interviews ÷ total Selected) and Overall Conversion Rate. The grid has one row per recruiter, most candidates first and Unassigned always last, with search, sorting and paging.

Its columns are Recruiter, Candidates, Interviews, R1 Clear Rate, Conversion Rate, Interviews per Hire and Top Drop-off (22 Dec 2026). R2 Clear Rate, TechEd Clear Rate, Selected and Pending were columns until then and were taken out to keep the table to a normal desktop width; they are in the row's funnel breakdown, Selected and Pending are also in the Conversion Rate cell's hover text, and any of them can be added back as a custom ratio column. Expanding a recruiter shows a funnel table (R1, R2, TechEd, Final) and the candidate list with each candidate's round results, final outcome and mismatch flag. The backend serves `GET /api/recruiters/stats` and `GET /api/recruiters/candidates`.

## Known gaps and open product decisions

The product decisions in this document are settled. Items 1–14 and 16 were built and verified on 7 Oct 2026 (see [archive/IMPLEMENTATION\_PLAN.md](archive/IMPLEMENTATION_PLAN.md)). Item 15 waits on the open decisions below.

### Changes built

| # | Area | Before | Now | Status |
| --- | --- | --- | --- | --- |
| 1 | R2 fallback | On by default | Off by default | Built |
| 2 | R2 passed, no TechEd, fallback off | Rejected, marked "(not used)" | Pending, awaiting TechEd | Built |
| 3 | TechEd without R2 data | Ignored when the TechEd toggle is off | TechEd is always final when it exists | Built |
| 4 | Benchmark metric | Selection Rate (Selected ÷ Interviews) | Pass Rate (Passes ÷ Interviews) | Built |
| 5 | Benchmark | SR Mean: one interview-weighted mean over every row | PRMedian: a true median per round, leaving out Low sample panelists | Built |
| 6 | Row deviation | Against one benchmark | Interview-weighted average of per-round deviations | Built |
| 7 | Panel Score Calibration | Distance from SR Mean | Distance from PRMedian | Built |
| 8 | Panel Score Downstream | Uses Selected when the row is not split by round, which duplicates Hit Ratio | Cleared-next counted round by round | Built |
| 9 | Pending in Hit Ratio | Always included by the dashboard | Excluded by default, with a user toggle | Built |
| 10 | Panelist grid columns | Panelist, Skills, Rounds, Interviews, Pending, Selected, Rejected, Selection Rate, Hit Ratio, Verdict | Panelist, Skills, Rounds, Interviews, Pass Rate, Deviation from PRMedian, Selected, Hit Ratio, Panel Score | Built |
| 11 | Round breakdown columns | Interviews, Selected, Rejected, Selection Rate, result labels | Round, Interviews, Pass, Reject, Pass Rate, Deviation from PRMedian, Selected | Built |
| 12 | Group By Skill, Round, Director | The same grid as Panelist | Their own columns and expansions, with Round grouped by round and then skill | Built |
| 13 | Time Period | Last 30 Days, Last Quarter (90 days), All Time | Last 30 Days, Month, calendar Quarter, Custom range | Built |
| 14 | Pending candidates | Backend endpoint only | A Pending tab | Built |
| 15 | API mode ingestion | Stub adapters | R1/R2 from the weekly Interview Ninja email, added with duplicate checks; TechEd from the Zoho API | Partly built: Zoho TechEd lookup on Excel Upload. Stored API-mode ingestion waits on open decisions |
| 16 | Director mapping | From the database table, empty for Excel data | Current director from the director API | Shows "Unassigned" until the API exists |

### Open decisions

| # | Question | Owner |
| --- | --- | --- |
| 1 | How will Panelytics connect to the Panelytics mailbox (for example Microsoft Graph or IMAP), and what is the mailbox address? | IT and Security |
| 2 | What are the director API's endpoint, fields and authentication? | Team that owns the director data |
| 3 | What is the exact weekly report format (sheet and column names), what day does it arrive, and who is alerted if it does not? | Interview Ninja team |

This document is the source of truth for product behaviour. It is kept in the repository as docs/FUNCTIONAL\_SPEC.md, and the PRDs, the technical design, the process guide and CLAUDE.md point to it. The code matches this document except for item 15. What comes next (report emails, API mode stored in PostgreSQL, single sign-on) is in [ROADMAP.md](ROADMAP.md).

## Glossary

| Term | Meaning |
| --- | --- |
| R1, R2 | First and second technical interview rounds, from Interview Ninja |
| TechEd | Final technical round, from the workbook's TechEd sheet or from Zoho |
| Panelist, Panel | The interviewer, identified by email. The display name is derived from the email. |
| Pass, Reject | A panelist's decision on one interview |
| Selected, Rejected, Pending | A candidate's final outcome across all rounds |
| Pass Rate | Passes ÷ Interviews |
| PRMedian | Median Pass Rate of panelists in the same round, leaving out Low sample panelists |
| Deviation | Pass Rate − PRMedian, in percentage points |
| Hit Ratio | Of a panelist's passes, the share that ended Selected |
| Interviews per Panel | A skill's interviews ÷ its distinct panelists |
| Next gate | The round after this one: R2 after R1, TechEd after R2, the final outcome after TechEd |
| R2 fallback | Optional rule that treats R2 as final when there is no TechEd decision; off by default |
| Panel Score | The 0–100 composite score, reported without any band or label |
| Low sample | A row with fewer than 5 interviews; its Panel Score is marked "low sample" |
| Recruiter | The `Scheduled By` value on a candidate's earliest R1; credited with all the candidate's interviews and their outcome |
| Conversion Rate | Of a recruiter's resolved candidates, the share Selected |

Sources: `backend/.../domain/` (RoundDetector, ResultMapper, FinalOutcomeResolver, StatsAggregator, PassRateBenchmark, VerdictScorer, NextGateResolver, RecruiterStatsAggregator), `frontend/src/pages/ResultsGrid.tsx`, `RecruiterGrid.tsx`, `DashboardPage.tsx`, `frontend/src/utils/customRatio.ts`. Where each rule lives in the code is listed in [TECHNICAL_DESIGN.md](TECHNICAL_DESIGN.md#41-where-each-rule-lives). This document was drafted with AI help from the code; a Wissen reviewer should validate it before it is shared.
