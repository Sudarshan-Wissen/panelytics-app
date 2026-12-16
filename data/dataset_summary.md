# Panelytics Dataset Summary

Reference for the bundled sample workbook `Panel_stats.xlsx` (repo root, and copied to
`backend/src/main/resources/sample/` so the dev dashboard is not empty at startup).

**This is invented data.** Every candidate, panelist and recruiter in it is made up. It is shaped
after the real Interview Ninja export (`Book 35.xlsx`) — same sheet names, same columns, same
vocabulary, including the `Not Scheduled` placeholder and the inconsistent `TechEd`/`TechED`
casing — so that code exercised against the sample behaves the same way against a real export.

Regenerated 15 Dec 2026. `backend/.../service/SampleWorkbookCoverageTest.java` asserts that the
sample still exercises each feature listed under "Feature coverage" below.

## Files

| File | What it is |
|---|---|
| `Panel_stats.xlsx` (repo root) | The workbook itself, and the only source of the extracts below |
| `data/R1_R2.csv`, `data/TechEd.csv` | One CSV per sheet |
| `data/panel_stats.json` | Both sheets as raw rows, header first |
| `data/panel_stats_structured.json` | Both sheets as objects keyed by column name |

---

## 1. Sheet: `R1_R2`

- **Rows**: 469 (plus a header). 315 distinct candidates, 16 distinct interviewers.
- **Interview dates**: 18 Jun 2026 – 14 Dec 2026, weighted towards recent weeks so the
  dashboard's Last 30 Days, Month and Quarter periods all show data.

| Column | Meaning |
|---|---|
| `Interviewer` | Panelist who ran the interview |
| `Candidate` | Candidate email — the key that joins rounds and the TechEd sheet together |
| `Interview` | Interview date |
| `Result` | `HIRE` 213, `MUST_HIRE` 67, `REJECT` 80, `KNOWLEDGE_GAP` 108, `NA` 1 (NA is excluded on ingest) |
| `Interview Set Name` | Round and skill, e.g. `R1 Java Revamped`. 41 distinct values |
| `Candidate Experience Level` | `BEGINNER` 148, `INTERMEDIATE` 170, `EXPERIENCED` 151. Not read by the app |
| `Scheduled By` | The recruiter. `Not Scheduled` on 56 rows, as the real export writes it |
| `Teched` | The panelist who ran this candidate's TechEd round; blank on 2 rows |

## 2. Sheet: `TechEd`

- **Rows**: 78 (plus a header). Deliberately carries extra columns around the five the app reads
  (`Month`, `Recruiters`, `Wissen SPOC`, `Client`, `Submission Date`, `Submission Status`), as the
  real export does, to prove the adapter matches by header name rather than column position.

| Column | Meaning |
|---|---|
| `CandidateEmail` | Join key back to `R1_R2.Candidate` |
| `Candidate Name` | Display name |
| `TechED Decision` | `TechEd Select` / `TechED Select` 41, `TechEd Reject` / `TechED Reject` 26, `TechED KG` 10, `TechED Scheduled` 1 (Scheduled is excluded) |
| `Profile Shared Date` | Date used for the TechEd row |
| `Final Status` | See below |

### Final Status vocabulary

The sheet carries every wording both workbooks use. Recruiter analysis funnels them into five
groups (`RecruiterStatsAggregator.FinalStatusGroup`); panel analytics only reads "Joined".

| Group | Wordings present | Count |
|---|---|---|
| Joined | `Joined` | 13 |
| Dropped after select | `Select Drop` 3, `Offer Declined` 4, `No Show` 3 | 10 |
| Document mismatch | `Documents Not Matched` | 5 |
| Rejected | `Teched Reject` 14, `TechEd Reject` 5, `CR1 Reject` 6 | 25 |
| In progress | `Offer Extended` 4, `Client Feedback Awaited` 5 | 9 |
| (none) | blank | 16 |

---

## 3. Feature coverage

The sample is generated to exercise these, and `SampleWorkbookCoverageTest` fails if one stops
being represented.

**Ingestion** — all four R1/R2 result labels plus `NA`; every round-marker spelling the detector
understands (`R1`, `R-1`, `Round 1`, `1st Round`, `First Round`, and the R2 equivalents); set
names with no round marker at all (`Power BI Developer`, `Cloud Engineer`, `BA - Scrum Master`,
`Devops Engineer`), which are skipped; a row with no interviewer and a row with no candidate,
both skipped; a blank `Teched` column, which lands in the "Unassigned TechEd panelist" bucket; a
TechEd row whose email has a leading newline and upper case, matched after trimming; extra
columns on the TechEd sheet.

**Outcomes** — Selected, Rejected and Pending; both Pending reasons (awaiting R2, awaiting
TechEd); a candidate whose two R1 rows disagree, folding to a fail; two conflicting TechEd
decisions for one candidate; a `TechED Scheduled` row that is excluded, leaving the candidate
Pending; a TechEd reject whose Final Status says `Joined`, where the Joined rule wins.

**Metrics** — a PRMedian in each round; panels well below and well above it (deviations from
−67 pp to +22 pp); every Verdict band, including Low sample (under 5 interviews) and Insufficient
data (a panel that never passes anyone); panelists spanning several skills and several rounds; a
skill covered by more than one panel, for Interviews per Panel.

**Recruiter analysis** — six named recruiters plus an Unassigned bucket; `Not Scheduled` rows the
candidate's own recruiter is inherited through; candidates whose every row says `Not Scheduled`,
which fall to Unassigned; a candidate named only on their R2 row; recruiters whose Top drop-off
is R1, R2 and TechEd respectively; all five Final Status groups.

**One candidate, one recruiter.** No candidate in this sample is scheduled by two different
people, per the product rule, so the recruiter-mismatch count reads zero throughout. That counter
exists for the real export, where roughly one candidate in forty does have two.

---

## 4. Relationships

- `R1_R2.Candidate` → `TechEd.CandidateEmail` joins a candidate's rounds to their TechEd
  decision, lowercased and trimmed on both sides.
- `R1_R2.Teched` is the only source of TechEd panelist attribution; the TechEd sheet has no
  interviewer column of its own.
- `R1_R2.Scheduled By` is the only source of recruiter attribution. A candidate takes the
  recruiter from their earliest R1 row that names one.
