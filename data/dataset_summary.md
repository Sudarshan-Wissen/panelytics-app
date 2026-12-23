# Panelytics Dataset Summary

Reference for the bundled sample workbook `sample_panel_stats.xlsx` (repo root, and copied to
`backend/src/main/resources/sample/` so the dev dashboard is not empty at startup).

**This is invented data.** Every candidate, panelist and recruiter in it is made up: names are Marvel and DC comic characters and the clients are fictional companies (Stark Industries, Wayne Enterprises, Oscorp, LexCorp, Daily Planet), so nobody can mistake it for real data. It is shaped
after the real Interview Ninja export (`Book 35.xlsx`) — same sheet names, same columns, same
vocabulary, including the `Not Scheduled` placeholder and the inconsistent `TechEd`/`TechED`
casing — so that code exercised against the sample behaves the same way against a real export.

Regenerated 22 Dec 2026 (comic-character names; every figure unchanged from 16 Dec) by `data/generate_sample_workbook.py`, which is the only way it should be
changed: it builds the data scenario-first and refuses to write anything if one of the behaviours
listed under "Feature coverage" is no longer represented. The seed is fixed, so two runs produce
the same file.

```
python data/generate_sample_workbook.py
cd backend && mvn test -Dtest=PanelStatsRegressionTest -Dregression.record=true
```

`backend/.../service/SampleWorkbookCoverageTest.java` asserts the same coverage from the Java side,
against the real ingestion and aggregation code rather than the generator's own arithmetic.

## Files

| File | What it is |
|---|---|
| `sample_panel_stats.xlsx` (repo root) | The workbook itself, and the only source of the extracts below |
| `data/generate_sample_workbook.py` | The generator that writes all of the above |
| `data/R1_R2.csv`, `data/TechEd.csv` | One CSV per sheet |
| `data/panel_stats.json` | Both sheets as raw rows, header first |
| `data/panel_stats_structured.json` | Both sheets as objects keyed by column name |

---

## 1. Sheet: `R1_R2`

- **Rows**: 768 (plus a header). 522 distinct candidates, 20 distinct interviewers.
- **Interview dates**: 15 Jun 2026 – 15 Dec 2026, weighted towards recent weeks so the
  dashboard's Last 30 Days, Month and Quarter periods all show data.

| Column | Meaning |
|---|---|
| `Interviewer` | Panelist who ran the interview |
| `Candidate` | Candidate email — the key that joins rounds and the TechEd sheet together |
| `Interview` | Interview date, `DD-Mon-YY`; blank on one row |
| `Result` | `HIRE` 371, `MUST_HIRE` 128, `REJECT` 141, `KNOWLEDGE_GAP` 127, `NA` 1 (NA is excluded on ingest) |
| `Interview Set Name` | Round and skill, e.g. `R1 Java Revamped`. 80 distinct values |
| `Candidate Experience Level` | `BEGINNER` / `INTERMEDIATE` / `EXPERIENCED`. Not read by the app |
| `Scheduled By` | The recruiter. `Not Scheduled` on 13 rows, as the real export writes it; blank on one |
| `Teched` | The panelist who ran this candidate's TechEd round; blank on 8 rows |

Seven named recruiters: Nick Fury, Phil Coulson, Pepper Potts, Maria Hill, Lucius Fox,
Lois Lane, Harley Quinn — each with a deliberately different funnel shape (see §3).

## 2. Sheet: `TechEd`

- **Rows**: 112 (plus a header). Deliberately carries extra columns around the five the app reads
  (`Month`, `Recruiters`, `Wissen SPOC`, `Client`, `Submission Date`, `Submission Status`), as the
  real export does, to prove the adapter matches by header name rather than column position.

| Column | Meaning |
|---|---|
| `CandidateEmail` | Join key back to `R1_R2.Candidate` |
| `Candidate Name` | Display name |
| `TechED Decision` | `TechEd Select` 45 / `TechED Select` 28, `TechEd Reject` 14 / `TechED Reject` 14, `TechED KG` 10, `TechED Scheduled` 1 (Scheduled is excluded) |
| `Profile Shared Date` | Date used for the TechEd row |
| `Final Status` | See below |

### Final Status vocabulary

The sheet carries every wording both workbooks use. Recruiter analysis funnels them into five
groups (`RecruiterStatsAggregator.FinalStatusGroup`); panel analytics only reads "Joined".

| Group | Wordings present | Count |
|---|---|---|
| Joined | `Joined` | 19 |
| Dropped after select | `Select Drop` 15, `Offer Declined` 6, `No Show` 3 | 24 |
| Document mismatch | `Documents Not Matched` | 9 |
| Rejected | `TechEd Reject` 6, `Teched Reject` 4, `CR1 Reject` 3 | 13 |
| In progress | `Offer Extended` 17, `Client Feedback Awaited` 7 | 24 |
| (none) | blank | 23 |

---

## 3. Feature coverage

The generator refuses to write the workbook if any of these stops being represented, and
`SampleWorkbookCoverageTest` fails if the Java side stops seeing it.

**Ingestion** — all four R1/R2 result labels plus `NA`; every round-marker spelling the detector
understands (`R1`, `R-1`, `Round 1`, `1st Round`, `First Round`, a trailing `R1`, and the R2
equivalents); set names with no round marker at all (`Power BI Developer`, `Cloud Engineer`,
`BA - Scrum Master`, `Devops Engineer`), which are skipped; a row with no interviewer and a row
with no candidate, both skipped; a row with no date; a blank `Teched` column, which lands in the
"Unassigned TechEd panelist" bucket; a TechEd row whose email has a leading newline and upper
case, matched after trimming; a candidate who appears only on the TechEd sheet; extra columns on
the TechEd sheet.

**Outcomes** — Selected, Rejected and Pending; both Pending reasons (awaiting R2, awaiting
TechEd); a candidate whose two R1 rows disagree, folding to a fail; two conflicting TechEd
decisions for one candidate; a `TechED Scheduled` row that is excluded, leaving the candidate
Pending; a TechEd reject whose Final Status says `Joined`, where the Joined rule wins.

**Panel metrics** — a PRMedian in each round; panels well below and well above it (deviations from
about −70 pp to +29 pp); Panel Scores spanning roughly 29 to 100, so the grid shows a weak, a
middling and a strong panel; both score statuses that are not a plain score — `LOW_SAMPLE` (Tarun
Gill, 3 interviews, which renders the score with "low sample" beside it) and `INSUFFICIENT_DATA`
(Jean Grey, 12 interviews and no passes at all, which renders "Not scored"); panelists covering
several skills and taking both R1 and R2; a skill covered by more than one panel, for Interviews
per Panel.

Two panels, `Tony Stark` and `Oliver Queen`, are built to an exact funnel shape rather than
drawn from the roster's rates, so each end of the Panel Score range is guaranteed whatever the
random draw does.

**Recruiter analysis** — seven named recruiters plus an Unassigned bucket; `Not Scheduled` rows
the candidate's own recruiter is inherited through; candidates whose every row says
`Not Scheduled`, which fall to Unassigned; a candidate named only on their R2 row; a blank
`Scheduled By` that falls through to the next R1 row; recruiters whose Top drop-off is R1
(Lucius Fox), R2 (Maria Hill) and TechEd (Pepper Potts) respectively; a recruiter whose book
is entirely still in flight (Harley Quinn), so Conversion Rate and the later clear rates render as
an em dash rather than a misleading zero; all five Final Status groups.

**Recruiter mismatch.** A small number of candidates have their R1 and R2 scheduled by different
people (16 Dec 2026 — the previous sample deliberately had none). The candidate still belongs to
their R1 recruiter; the second name only shows up as the mismatch count in the row expansion. It
stays a minority, as it is in the real export.

---

## 4. Relationships

- `R1_R2.Candidate` → `TechEd.CandidateEmail` joins a candidate's rounds to their TechEd
  decision, lowercased and trimmed on both sides.
- `R1_R2.Teched` is the only source of TechEd panelist attribution; the TechEd sheet has no
  interviewer column of its own.
- `R1_R2.Scheduled By` is the only source of recruiter attribution. A candidate takes the
  recruiter from their earliest R1 row that names one.
