# Panelytics — Process Guide

**Updated:** 23 Dec 2026 · **Audience:** everyone who uses Panelytics (delivery and talent
leaders, panel coordinators, directors, recruiters' leads) and the administrator who runs it

How to use every feature of Panelytics, step by step, and the routine processes around it.
For the exact definition of any number, open the **Ratio Guide** in the app or read
[FUNCTIONAL_SPEC.md](FUNCTIONAL_SPEC.md).

**Contents**

1. [What Panelytics answers](#1-what-panelytics-answers)
2. [Signing in](#2-signing-in)
3. [Finding your way around](#3-finding-your-way-around)
4. [Loading data](#4-loading-data)
5. [Choosing what to look at](#5-choosing-what-to-look-at)
6. [Panel Stats](#6-panel-stats)
7. [Recruiter Stats](#7-recruiter-stats)
8. [Pending Candidates](#8-pending-candidates)
9. [Ratio Guide and custom columns](#9-ratio-guide-and-custom-columns)
10. [Common workflows](#10-common-workflows)
11. [Administrator processes](#11-administrator-processes)
12. [Troubleshooting](#12-troubleshooting)

---

## 1. What Panelytics answers

Panelytics turns R1, R2 and TechEd interview records into numbers that show which
interview panels, skills and recruiters need attention:

- **Calibration:** is a panel passing far more, or far fewer, candidates than its peers in
  the same round, and do the candidates it passes go on to be selected?
- **Capacity:** which skills depend on too few panels, and which rounds lose the most
  candidates?
- **Rollup:** how does each director's group of panels perform?
- **Recruiting:** how many of each recruiter's candidates are selected, and how much panel
  time does each hire take?
- **Follow-up:** which candidates are still waiting for their next round?

The app reports numbers; it does not grade anyone. A panel's figures are a starting point
for a conversation, read alongside the context only its lead has.

## 2. Signing in

1. Open the Panelytics address your administrator gave you. You land on the **Sign in** page.
2. Enter your **Username** and **Password** and select **Sign in**. A note appears if
   Caps Lock is on.
3. After 5 wrong passwords in a row the account is locked for 15 minutes.

**Creating your own account.** If the login page shows **Create an account**, self-service
sign-up is on:

1. Select **Create an account**.
2. Enter your **Work email** (only the allowed company domain is accepted), a **Password**
   and **Confirm password**.
3. Select **Create account**, then sign in with that email and password.

If there is no **Create an account** link, ask the administrator for an account
(see [§11.2](#112-adding-or-removing-a-user)).

**Signing out.** Select **Sign out** at the top right. Sessions also end after 2 hours
without activity; you are returned to the sign-in page and can carry on after signing in.

## 3. Finding your way around

The bar at the top of every page has:

- **Home**: what Panelytics is, with **Explore Dashboard** and **Show ratio guide**.
- **Dashboard**: the analysis itself.
- Your username, **Sign out**, and the **sun/moon button** that switches between light and
  dark themes. The choice is remembered on this browser.

The dashboard reads from top to bottom:

1. **Data source**: which workbook is loaded, its row count and date range.
2. **Tabs**: **Panel Stats**, **Recruiter Stats**, **Pending Candidates**, each with its row count.
3. **Filters**: Group by, Period, and Include pending.
4. **KPI cards**: headline totals for the current tab and filters.
5. **The table** for the current tab.

Keyboard users can press Tab on arrival and choose **Skip to analysis** to jump to the table.

## 4. Loading data

### 4.1 What is loaded when you arrive

The **Data source** strip shows the workbook the numbers come from, for example
"Excel workbook sample_panel_stats.xlsx · 872 rows · 2026-06-15 to 2026-12-15". A
**SAMPLE** tag means it is the invented sample data, not real interviews.

There is **one loaded workbook for everyone**. When anyone uploads a file, every user sees
that file's numbers. Restarting the app clears it.

### 4.2 Uploading a workbook

You need an Excel (.xlsx) export from Interview Ninja with an R1/R2 sheet and, optionally,
a TechEd sheet. The required columns are listed in
[FUNCTIONAL_SPEC.md](FUNCTIONAL_SPEC.md#expected-workbook-columns); column order does not matter.

1. In the Data source strip, select **Excel**, then **Upload file** (or **Replace file**).
   You can also drag an .xlsx file anywhere onto the page.
2. Drop the file on the box or click it to browse. The file name and size appear.
3. Check the sheet names: **R1/R2 sheet name** (default `R1_R2`) and
   **TechEd sheet name (optional)** (default `TechEd`).
4. Tick **Fetch TechEd from Zoho** only if TechEd decisions should come from Zoho Recruit
   instead of the TechEd sheet. This needs Zoho to be configured by the administrator.
5. Select **Ingest File**. When it finishes, the strip shows the new file, and the Period
   widens to cover the file's dates so nothing is hidden.

If the upload fails, the message says why (for example a sheet name that doesn't exist).
Fix it and select **Ingest File** again.

Rows that cannot be used are skipped, not guessed at: rows without a candidate or
interviewer, set names without a round, results such as "NA", and (when a period is
selected) rows without a date. See [FUNCTIONAL_SPEC.md](FUNCTIONAL_SPEC.md#rows-that-are-skipped).

### 4.3 Live API mode

Selecting **Live API** shows the planned API mode, in which data will arrive on its own
from Interview Ninja's weekly report and Zoho and be kept in the database. It is not
connected yet, so it reports "Not reachable. Upload a workbook to carry on." Use **Excel**
until your administrator announces API mode ([ROADMAP.md](ROADMAP.md)).

## 5. Choosing what to look at

| Control | Options | What it does |
|---|---|---|
| **Tabs** | Panel Stats, Recruiter Stats, Pending Candidates | Switch the table and the KPI cards |
| **Group by** (Panel Stats only) | Panelist, Skill, Round, Director | Choose the question the table answers (see §6.3) |
| **Period** | Last 30 Days, Month, Quarter, Custom | Limit every number to interviews in that range. Month and Quarter show a picker; Custom shows from and to dates |
| **Include pending in Hit Ratio** (Panel Stats) / **in Conversion Rate** (Recruiter Stats) | Off (default) or on | Off: candidates still in progress are left out. On: they count as not yet selected |

Every number on the page, including the benchmark, follows the Period. The search box filters
rows on screen but never changes the benchmark.

## 6. Panel Stats

### 6.1 KPI cards

**Interviews** (with the date range), **Hit Ratio** ("X selected of Y resolved"),
**Pass Rate** ("X passed of Y") and the number of **Panelists**, **Skills**, **Rounds**
or **Directors** in the current view.

### 6.2 The PRMedian benchmark strip

Above the table, for example "PRMedian benchmark · R1 69.6% · R2 73.7% · TechEd 71.4%".
Each figure is the median pass rate of the panels in that round for the period (panels with
fewer than 5 interviews are left out). Each panel's **Deviation** is measured against these.

### 6.3 The four views

| Group by | Question | One row per | Expand a row to see |
|---|---|---|---|
| **Panelist** | How is each panel doing against its peers? | Panelist | Round breakdown and every interview with its next-round result |
| **Skill** | Are there enough panels for each skill? | Skill | The skill's panelists |
| **Round** | How many candidates pass each round, overall and per skill? | Round, with skill sub-rows | — |
| **Director** | How is each director's group of panels doing? | Director | The director's panelists |

Director shows every panelist under **Unassigned** until the director data source is
connected.

### 6.4 Reading a panel's row

| Column | Read it as |
|---|---|
| **Interviews** | How much evidence there is. Under 5, treat everything as tentative |
| **Pass Rate** | Share of this panel's interviews marked Select |
| **Deviation from PRMedian** | How far its pass rate is from the round's median, in percentage points. Large negative: much stricter than peers. Large positive: much more lenient. The small bar shows the size and direction |
| **Selected** / **Hit Ratio** | Of the candidates it passed, how many were finally selected |
| **Panel Score** | A 0–100 summary of hit ratio, calibration, how many passes cleared the next round, and sample size. "low sample" means under 5 interviews; "Not scored" means not enough data |

**Panel Score details.** Click the score to open a popover with its four inputs, their
weights and a short **Reading** that describes what the numbers show. The weights are a
proposal that has not yet been checked against hiring outcomes, so read the inputs, not just
the total.

**Help on any heading.** Hover over a column heading for a one-line definition. Hover over
truncated text (such as a long skill list) to see all of it.

### 6.5 Search, sort and pages

- **Search** (top right of the table) filters by panelist, skill or director as you type.
  The **×** clears it.
- Click a **column heading** to sort; click again to reverse. Blanks always sort last.
- The table shows 20 rows a page; use the controls below it to move between pages.
- Click a row (or its arrow) to **expand** it; click again to close.

## 7. Recruiter Stats

Each candidate belongs to the recruiter named in **Scheduled By** on their earliest R1
interview. That recruiter is credited with all the candidate's interviews and their final
outcome. "Not Scheduled" or a blank means no recruiter; such candidates appear under
**Unassigned**, always last.

**KPI cards:** Recruiters; Candidates; Interviews (split R1 / R2 / TechEd, plus overall
interviews per hire); Overall Conversion Rate ("X of Y selected").

**Columns:**

| Column | Read it as |
|---|---|
| **Candidates** | Distinct candidates credited to the recruiter in the period |
| **Interviews** | All their interviews; hover for the split by round |
| **R1 Clear Rate** | Of their candidates with an R1 result, the share who passed |
| **Conversion Rate** | Of their candidates with a final outcome, the share selected; hover for selected, rejected and pending counts |
| **Interviews per Hire** | Panel interviews used for each candidate selected. Lower means less panel time per hire. "—" when nobody was selected |
| **Top Drop-off** | The round where most of their rejected candidates failed |

**Expand a recruiter** to see the funnel (R1, R2, TechEd, Final), the Final Status groups
(Joined, Dropped after select, Document mismatch, Rejected, In progress) when the data has
them, and each candidate with their round results and outcome. A **mismatch** flag means
someone else scheduled one of that candidate's interviews; it is common and not an error.

Compare recruiters over the same period: candidates still in progress make Interviews per
Hire look high in a short period.

## 8. Pending Candidates

Candidates who passed a round and have no final outcome yet, longest wait first.

| Column | Meaning |
|---|---|
| Candidate | Name and email |
| Skill | Skill interviewed for |
| Last round passed | R1 or R2 |
| Panelist | Who passed them in that round |
| Days waiting | Days since that interview |
| Reason | For example "R1 Select — awaiting R2" or "R2 Select — awaiting TechEd" |

Use it to chase candidates who have waited too long for their next round. The list follows
the Period filter.

## 9. Ratio Guide and custom columns

Both buttons sit at the top right of the Panel Stats and Recruiter Stats tables, after the
search box.

### 9.1 Ratio Guide (read-only)

Select **Ratio Guide** to see how every number on the current tab is calculated, and the
variables you can use in a custom column. Nothing in it changes the table. Close it with
**×**, Escape, or by clicking outside it.

### 9.2 Adding a custom column

Select **Custom column** (or **Add a custom column** at the foot of the Ratio Guide).

1. **Column name**: what the heading should say, for example "Selection rate".
2. **Formula**: arithmetic on the listed variables. Click a variable under
   **Insert a variable** to put it at the cursor; hover a variable for its meaning.
   Example: `Selected / Interviews * 100`.
3. **Decimals** (0–4) and **Suffix** (for example `%`, or empty for a plain number).
4. Check **Preview on sample values**: it shows the result on example numbers, or
   "Can't evaluate yet" while the formula is incomplete.
5. Select **Add column**. The column appears at the end of the table, sortable like any
   other, and the button shows how many custom columns you have.

**To remove one**, open **Custom column** and select **×** next to it under
**In the table now**.

Things to know:

- Panel Stats and Recruiter Stats have **different variables** and keep **separate**
  custom columns.
- A row shows "—" where a variable it needs has no value (for example a rate with nothing
  resolved yet), rather than treating it as zero.
- Custom columns last until you close or reload the browser tab. They are not shared with
  other users.

## 10. Common workflows

**Monthly panel calibration review.**
1. Panel Stats, Group by **Panelist**, Period **Month** (last month).
2. Sort by **Deviation from PRMedian**. Look at the largest negative and positive values
   that have 5 or more interviews.
3. For each, compare **Hit Ratio**: a lenient panel whose passes are later rejected
   downstream may need recalibrating; a strict panel with a high hit ratio may be filtering
   too hard.
4. Expand the row and open the Panel Score popover before raising it with the panel.

**Skill capacity check.**
1. Group by **Skill**, Period **Quarter**.
2. Sort by **Interviews per Panel**. A high figure, or a skill with one or two panels,
   suggests adding panels.
3. Expand the skill to see which panels carry the load.

**Funnel check.** Group by **Round**. Compare each skill's pass rate with its round's
overall pass rate to find where candidates drop.

**Recruiter review.**
1. **Recruiter Stats**, Period **Quarter**.
2. Compare **Conversion Rate** and **Interviews per Hire**; check **Top Drop-off** for
   where each recruiter's candidates are lost.
3. Expand a recruiter to see individual candidates.

**Chasing in-flight candidates.** **Pending Candidates**, Period covering the last two
months; follow up the longest waits with the panel or recruiter named.

## 11. Administrator processes

Technical detail for each is in [DEPLOYMENT.md](../DEPLOYMENT.md).

### 11.1 Refreshing the data (until API mode)

1. Export the latest R1/R2 and TechEd data from Interview Ninja as one workbook.
2. Upload it ([§4.2](#42-uploading-a-workbook)). It replaces the previous data for everyone,
   so tell users when you do it.
3. Check the Data source strip shows the new file, row count and date range.

Once API mode is live, data arrives weekly on its own and this step stops.

### 11.2 Adding or removing a user

- **Accounts set by the administrator:** generate a password hash with
  `java -jar panelytics-backend.jar hash-password` (or `docker run --rm -it panelytics hash-password`),
  add `username:hash` to `PANELYTICS_USERS` (comma-separated), and restart the app.
  To remove access, delete the entry and restart.
- **Self-service sign-up:** set `PANELYTICS_REGISTRATION_ENABLED=true` (and
  `PANELYTICS_REGISTRATION_DOMAIN`, default `wissen.com`). Registered accounts are kept in
  the database, so use PostgreSQL rather than the in-memory default when this is on.

### 11.3 Connecting Zoho for TechEd

Set `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET` and `ZOHO_REFRESH_TOKEN` as secrets (Key Vault
in Azure) and restart. Never put them in a file in the repository.

### 11.4 Releasing a new version

1. Changes are reviewed and merged; CI must pass (backend tests and frontend build).
2. A qualified Wissen reviewer checks any change to a metric or rule against
   [FUNCTIONAL_SPEC.md](FUNCTIONAL_SPEC.md).
3. Build the image (`docker build -t panelytics .`), push it to the registry and restart
   the App Service. Users are signed out and the uploaded workbook is cleared, so upload it
   again afterwards.
4. Check `/actuator/health/readiness` and sign in.

### 11.5 Report emails (planned)

Scheduled panel report emails, weekly or monthly and configurable, are the next planned
feature ([ROADMAP.md](ROADMAP.md#phase-3--scheduled-report-emails)). This section will
describe how to set the schedule and recipients once it exists.

### 11.6 If data is exposed by mistake

If real candidate or panelist data, a password or a secret is shared somewhere it should
not be (a chat, a ticket, an unapproved tool or host), tell **Security, Compliance and IT**
straight away, and rotate any exposed secret. Only use approved Wissen environments for real
data; the Render demo is for sample data only.

## 12. Troubleshooting

| What you see | Why, and what to do |
|---|---|
| Back on the sign-in page with a notice | Your session expired. Sign in again |
| "Too many failed sign-in attempts" | The account is locked for 15 minutes after 5 failures. Wait, then sign in |
| An error instead of the table | The backend is unreachable or returned an error. Reload; if it continues, tell the administrator |
| The numbers changed without you doing anything | Someone uploaded a new workbook, which replaces the data for everyone |
| A table is empty | Nothing falls in the Period. Widen it, or choose Custom with the file's dates |
| Every panelist is under "Unassigned" in Director view | Expected until the director data source is connected |
| A panel shows "low sample" or "Not scored" | Fewer than 5 interviews, or not enough resolved outcomes to score |
| "Fetch TechEd from Zoho" fails | Zoho credentials are not configured; untick it to use the TechEd sheet |
| A custom column shows "—" | A variable in the formula has no value for that row |
| Custom columns disappeared | They last for one browser session; add them again |
