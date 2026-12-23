# Panelytics — Panel Analytics PRD

**Status:** Shipped and in active development (phases 0–2 done; see [ROADMAP.md](ROADMAP.md))
**Prepared:** 24 Sep 2026 · **Updated:** 23 Dec 2026
**Owner:** Sudarshan Garg
**Audience:** product owner, stakeholders and the team deciding what to build next
**Doc type:** Living document. §5 reflects shipped code; target behaviour is
defined in `FUNCTIONAL_SPEC.md`.

**Scope of this PRD:** interview-panel analytics: the Panel Stats tab (Group By
Panelist, Skill, Round and Director), the Panel Score, and the Pending Candidates tab.
Recruiter analytics has its own PRD, **`PRD_RECRUITER_ANALYSIS.md`**. The two
features share ingestion, sign-in and the dashboard shell, but neither changes
the other's numbers.

Companion documents in this folder: **[FUNCTIONAL_SPEC.md](FUNCTIONAL_SPEC.md) (the source of
truth for product behaviour: ratios, benchmark, Panel Score, Group By views,
ingestion)**, [PRD_RECRUITER_ANALYSIS.md](PRD_RECRUITER_ANALYSIS.md) (recruiter analytics),
[TECHNICAL_DESIGN.md](TECHNICAL_DESIGN.md) (architecture, API, plug-in points) and
[PROCESS_GUIDE.md](PROCESS_GUIDE.md) (how to use each feature). The [master document](../README.md)
lists every document. Where this PRD and the functional spec disagree, the
functional spec wins.

---

## 1. Executive summary

Panelytics replaces an ad-hoc, single-file HTML tool that Wissen panel leads
used to manually eyeball interviewer hit ratios from an uploaded spreadsheet.
It is being rebuilt as a proper client/server application (Java/Spring Boot
plus React) so the same trusted domain logic — round detection, pass/fail
mapping, final-outcome resolution, weighted aggregation — gains a real
backend, a real data model, and room to grow into scheduled reporting and
live ingestion from Wissen's actual hiring systems (Interview Ninja, Zoho
Recruit).

Today, a signed-in panel lead or manager can **upload the standard R1/R2 +
TechEd workbook** (or start from the default workbook loaded at startup) and
immediately see per-panelist (or per-skill, per-round, per-director) Pass
Rates, Deviation from the round's peer median (PRMedian), Hit Ratios, a
0–100 **Panel Score** that summarises four inputs without grading anyone, and a
drill-down into the individual interviews behind any row. The product is
centred on **Pass Rate compared with the median Pass Rate of peers in the same
round**, so a panel that rejects 9 of 10 candidates while most reject about 5
stands out as likely to be losing good candidates.

Live API ingestion, scheduled email reports and SSO are out of scope for this
stage. They are staged for later phases, and the architecture is already
shaped around them (see §8).

> **Read this alongside** [ROADMAP.md](ROADMAP.md) (what is built and what comes next).
> The original phased plan and the early results-table spec are in [archive/](archive/README.md).

## 2. Problem & background

Wissen runs a multi-round technical interview pipeline (R1 → R2 → TechEd)
staffed by internal panelists. Two structural problems motivated this
rebuild:

1. **No memory between uploads.** The original tool
   (`panel_hit_ratio_tool.html`) computed everything client-side from one
   uploaded file, with zero persistence by design; re-uploading reset all
   state. That was right-sized for "scan one file," but it cannot support
   month-over-month trends, scheduled reports, or a Pending-candidates view
   that survives a page refresh.
2. **No accountable, comparable signal per panelist.** Hit ratio alone
   doesn't say whether a panelist is miscalibrated (too strict or too lenient
   versus the bench), whether their sample size is even large enough to
   trust, or what happens to the candidates they pass in the next round.
   Management needed one comparable, explainable number per panelist, skill,
   or director, not a raw percentage.

The fix requires a real backend and database, not a UI polish pass, which is
why this is a ground-up Java/Spring Boot plus React rebuild rather than an
extension of the HTML prototype (full reasoning in the architecture plan,
§1).

## 3. Goals & non-goals

**Goals:** Port the existing, trusted domain rules to a tested Java core.
Give the tool memory (persistence). Show which panels pass far fewer (or far
more) candidates than their peers in the same round. Support Group By
Panelist (panel performance), Skill (panel capacity per skill), Round (pass
funnel by round, then skill) and Director (each director's bench). Surface a
defensible, explainable per-row score. Let a lead drill from an aggregate
row into the underlying interviews. Keep the ingestion source swappable
(Excel today, live APIs later) without touching downstream logic.

**Non-goals (this stage):** Live Interview Ninja / Zoho ingestion. Scheduled
email reports. PDF/Excel report generation. SSO and role-based access.
Multi-tenant or cross-company use. A validated statistical model behind the
Panel Score weights (see §10). A mobile-native app. Recruiter performance, which
is covered separately in `PRD_RECRUITER_ANALYSIS.md`.

## 4. Users & personas

| Persona | What they need from Panelytics |
|---|---|
| **Panel lead / hiring manager** | See how each panelist under them is calibrated (too strict or too lenient), spot who needs coaching, and drill into specific interviews when a number looks off. |
| **Senior management / delivery leadership** | Roll the same numbers up by Director or Skill to see which practice areas or reporting lines have a hiring-quality problem, without reading raw spreadsheets. |
| **Recruitment ops (uploader)** | Upload the latest R1/R2 + TechEd workbook and get immediate, correct numbers without a manual VLOOKUP exercise. |
| **Engineering (future)** | Extend the adapter interface to real Interview Ninja / Zoho APIs and build the reporting/scheduling layer on top of the same domain core, without relitigating the business rules. |

## 5. Current product — what's actually live

This reflects the code as of this document's date.

### 5.1 Data ingestion — Shipped, partially real

- **Excel upload (real, working path).** A user uploads the standard
  two-sheet workbook (R1/R2 plus optional TechEd); the backend parses it with
  Apache POI and holds the parsed rows in an in-memory store. The dashboard's
  KPIs and table are then driven by real `/api/stats` calls against that data.
- **Default workbook at startup.** When
  `panelytics.ingestion.default-workbook.location` is set (on in dev, with the
  sample workbook), the backend loads it at startup so the dashboard is not
  empty after sign-in. The first upload replaces it.
- **TechEd from Zoho (real, optional).** A "Fetch TechEd from Zoho" checkbox
  on the upload screen makes the backend ignore the TechEd sheet and look up
  every R1/R2 candidate email in Zoho Recruit instead, mapping each
  application's status with the same TechEd decision rule. Still in memory
  only; nothing is stored. See `FUNCTIONAL_SPEC.md`, "TechEd from Zoho on
  Excel Upload".
- **"Live API Mode" toggle — presentation only, not functional yet.** The
  dashboard has a Live API Mode / Excel Upload switch. Live API Mode does not
  call a real Interview Ninja endpoint: `InterviewNinjaAdapter` is a stub that
  throws `UnsupportedOperationException`, and the Zoho client is used only by
  the Excel upload's TechEd option above. **This is a UI preview of the
  API-mode experience**, not a working integration, and should not be
  represented to stakeholders as live today.
- Uploaded data is **not persisted**: a new upload replaces the previous one
  outright, and a backend restart clears it. This is a deliberate product
  decision for now (see §11), not a bug.

### 5.2 Analytics dashboard & results grid — Shipped

- **KPI strip:** Total Interviews, Overall Hit Ratio, Overall Pass Rate, and
  the count of rows in the current Group By, recomputed live from the current
  view.
- **Group By** Panelist, Skill, Round or Director, and **Time Period** (Last
  30 Days, Month, calendar Quarter, Custom range), both driving the same
  `/api/stats` query so every view stays consistent with the underlying data.
  After an upload the period widens to cover the file's dates.
- **ag-Grid results table** with sortable columns, pagination, and a live
  search box. Each Group By view has its own columns and expansion
  (`FUNCTIONAL_SPEC.md`, Dashboard behaviour).
- **Row expansion / drill-down:** expanding a panelist row shows a per-round
  breakdown (Interviews, Pass, Reject, Pass Rate, Deviation from PRMedian,
  Selected) and the individual interviews behind that row, each showing
  whether the candidate cleared the next gate, served by
  `GET /api/stats/rows`.
- **Ratio Guide and custom columns:** a read-only **Ratio Guide** explains every
  number on the tab. A separate **Custom column** button opens a builder where a
  user defines a derived metric from the row's values (Interviews, Passes,
  Rejects, PassRate, PRMedian, Deviation, HitRatio, Selected and so on), with
  one-click variables and a live preview, and adds it as a sortable column for
  the session.
- **Hover help:** every column heading shows a one-line definition on hover.
- **Pending tab:** lists candidates whose final outcome is still Pending, with
  the last round passed and days waiting.
- Full light/dark theming, persisted per browser.

### 5.3 Panel Score — Shipped

Each row gets a **Panel Score**: a weighted 0–100 composite of four inputs (Hit
Ratio, Calibration against PRMedian, Downstream next-gate survival, Sample
size), shown with its breakdown and a short factual **Reading** in a popover so
a panel lead can see what is behind the number. Since 16 Dec 2026 it carries
**no Good / OK / Bad label and no judgement colour**: the app reports numbers
and does not grade panels. Rows under 5 interviews are marked "low sample";
rows that cannot be scored read "Not scored". See §6 for the formula and §10
for what is still unvalidated about it.

### 5.4 Pending candidates

A candidate who passed R1 or R2 but has no next-round result yet is tracked as
a genuine third state, **Pending**, not silently counted as a reject. This was
a deliberate correction made when porting the original tool's logic
(`FinalOutcomeResolver`), because the original quietly inflated
downstream-reject-rate with still-in-flight candidates.

### 5.5 Functional spec changes — built 7 Oct 2026

`FUNCTIONAL_SPEC.md` settled the open product decisions and changed several
behaviours. All of them except API-mode ingestion were built and verified on
7 Oct 2026 ([archive/IMPLEMENTATION_PLAN.md](archive/IMPLEMENTATION_PLAN.md)); the spec's "Changes built" table is the
full list. The main ones:

- **Benchmark:** Pass Rate (Passes ÷ Interviews) replaces Selection Rate, and
  **PRMedian**, a true median per round that leaves out panelists with fewer
  than 5 interviews in that round, replaces the interview-weighted SR Mean. A
  panelist's row deviation is the interview-weighted average of their
  per-round deviations.
- **Final outcome:** the R2 fallback is off by default; a TechEd decision is
  always final when it exists, even with no R2 data; an R2 pass with no TechEd
  yet is Pending.
- **Hit Ratio:** pending candidates excluded by default, with a user toggle.
- **Panel Score:** same 40/25/25/10 weights (the Good/OK/Bad bands were removed
  on 16 Dec 2026); Calibration now
  measures distance from PRMedian, and Downstream counts the next gate round
  by round so it no longer duplicates Hit Ratio.
- **Grid:** each Group By view has its own columns and expansion.
- **Time Period:** Last 30 Days, Month, calendar Quarter, Custom range.
- **Pending tab:** a screen listing in-flight candidates and days waiting.

### 5.6 Sign-in and access — Shipped (interim)

- Every `/api/**` endpoint needs a signed-in session. Accounts come from the
  `PANELYTICS_USERS` setting (username and bcrypt hash). There is no default
  account outside the dev profile.
- Self-service registration for `@wissen.com` addresses can be switched on by
  configuration (`panelytics.registration.*`); it is off by default and on in
  dev.
- CSRF protection, account lockout after repeated failed sign-ins, and
  security headers are in place.
- **Every signed-in user sees every panelist's numbers.** There are no roles
  yet. Entra ID SSO and role-based access are Phase 5.

### 5.7 Build, packaging and CI

- The backend passes `mvn clean test` (the current count is in
  [backend/README.md](../backend/README.md)), including sign-in tests, a regression test that pins the panel output for
  the bundled sample workbook, and a coverage test that keeps that sample
  exercising every feature), and the app has been run end to end against the
  sample workbook. Zoho is tested against a local mock server; no test calls
  the real Zoho API.
- One Docker image builds the frontend and backend, and Spring Boot serves
  both (`DEPLOYMENT.md`). CI builds and tests on pushes to `main` and
  `develop` and on pull requests; nothing deploys automatically.

## 6. Metrics glossary

Target definitions from `FUNCTIONAL_SPEC.md`, which has the formulas and
worked examples.

| Metric | Definition |
|---|---|
| **Pass Rate** | `Passes / Interviews`: the share of interviews a panelist passed at their own round. The headline measure of how strict a panel is. |
| **PRMedian** | The median Pass Rate of all panelists in the same round (R1, R2, TechEd) for the selected period, leaving out panelists with fewer than 5 interviews in that round. |
| **Deviation from PRMedian** | `Pass Rate − PRMedian` per round, in percentage points. A panelist's row shows the interview-weighted average of their per-round deviations. Large negative = rejects far more than peers. |
| **Hit Ratio** | Of the candidates a panelist passed, the share that ended Selected: `Selected / (Selected + Rejected)`, with Pending added to the denominator only when the user turns on the toggle. |
| **Selected** | Final selects among the panelist's passes. |
| **Panel Score** | `0.40 × HitRatio + 0.25 × Calibration + 0.25 × Downstream + 0.10 × Sample`, rounded, with no band or label; rows under 5 interviews are marked "low sample". Calibration = `max(0, 100 − abs(Deviation) / PRMedian × 100)`. |
| **Pending** | A candidate with no final outcome yet (passed R1 with no R2, or passed R2 with no TechEd). Excluded from Hit Ratio by default. |
| **Cleared next gate** | Did this candidate clear R2 (after an R1 pass), TechEd (after an R2 pass), or the final decision (after a TechEd pass)? A candidate rejected at this round has no next gate (shown as a dash). |
| **Interviews per Panel** | A skill's interviews ÷ its distinct panelists; the capacity measure in Group By Skill. |

## 7. Representative user stories

- As a **panel lead**, I upload this month's workbook and immediately see
  which of my panelists are outliers on Pass Rate and Hit Ratio, without
  opening Excel.
- As a **panel lead**, when a panelist's Panel Score is low, I open the
  breakdown popover to see whether it comes from Hit Ratio, calibration, the
  next round, or just a thin sample.
- As a **panel lead**, I click into a flagged row to see the actual
  candidates behind it and whether they cleared the next round, before
  raising it with the panelist.
- As a **delivery leader**, I switch Group By to Director to see which
  reporting line has a hiring-quality issue, not just which individual.
- As a **panel lead**, I sort by Deviation from PRMedian to find panels that
  reject far more candidates than their peers in the same round.
- As a **talent leader**, I group by Skill to see how many panels each skill
  has and how many interviews each panel carries, to decide where to add
  panels.
- As a **talent leader**, I group by Round to see how many candidates pass
  each round, and which skills pass well below the round's overall rate.
- As a **director**, I expand my row in Group By Director to see each of my
  panelists' Pass Rate, Hit Ratio and Panel Score.
- As a **manager**, I check the Pending tab so I know which candidates are
  still mid-pipeline before drawing conclusions from this month's numbers.
- *(Phase 3, not yet built)* As a **delivery leader**, I receive the panel
  report by email automatically, weekly or monthly as configured, and can
  download any past report on demand.
- *(API mode, not yet built)* As **recruitment ops**, I no longer upload a
  workbook at all; R1/R2 data arrives from Interview Ninja and TechEd data
  syncs from Zoho.

## 8. Roadmap & phasing

Full detail, including the agreed design for report emails and what blocks API
mode, is in [ROADMAP.md](ROADMAP.md). Summary:

| Phase | Scope | Status |
|---|---|---|
| **0** | Domain core ported to framework-free, tested Java (round detection, outcome resolution, aggregation). | ✅ Done |
| **1** | Backend and database stood up; Excel ingestion moved server-side. | ✅ Done. Builds and tests pass with Maven; run end to end against the sample workbook |
| **2** | Group By Director/Skill, Pending view plus toggle, time periods, results-grid rework, Panel Score, row drill-down. | ✅ Shipped |
| **2.1** | `FUNCTIONAL_SPEC.md` changes: Pass Rate and PRMedian, final-outcome rule changes, new grid columns, Skill/Round/Director views, Pending tab, new time periods. | ✅ Built 7 Oct 2026 (see [archive/IMPLEMENTATION_PLAN.md](archive/IMPLEMENTATION_PLAN.md)) |
| **2.2** | Interim sign-in, optional self-registration, default workbook at startup, Docker image and CI. | ✅ Shipped |
| **2.3** | Recruiter Stats tab (`PRD_RECRUITER_ANALYSIS.md`), Interviews per Hire, Ratio Guide and Custom column split, column hover help. Does not change panel analytics. | ✅ Built 14–23 Dec 2026; the 90-day recruiter lock is deferred |
| **3** | Report builder (PDF/Excel), scheduled panel report email (weekly or monthly, configurable), on-demand download of past reports. | ⬜ Not started; design agreed |
| **4** | API-mode ingestion stored in PostgreSQL: R1/R2 from the Interview Ninja weekly email; TechEd from Zoho; director API for panelist-to-director mapping. | 🟡 Plug-in points built (adapter interface, Zoho client, database schema, database fallback). Waiting on the open decisions in §10. Live API Mode is a preview |
| **5** | Entra ID SSO and role-based access, observability, deployment pipeline, secrets management, data-retention review. | ⬜ Not started (Docker image and build/test CI already exist) |

## 9. Explicitly out of scope right now

- No single sign-on and no roles: sign-in is the interim
  `PANELYTICS_USERS` login, and every signed-in user can see every panelist's
  numbers (see §11).
- No scheduled or on-demand report generation (PDF/Excel) or email delivery.
- No live ingestion from Interview Ninja, and no stored ingestion from Zoho;
  Excel upload is the only real data path (optionally with TechEd looked up
  in Zoho per upload).
- No cross-session persistence of an uploaded workbook; a restart or a new
  upload discards the previous one.
- No chart/trend visualization yet; it needs the stored history API mode brings.
- No director mapping: it will come from a director API whose details are
  awaited. Until then every panelist rolls up under "Unassigned", in both
  Excel and API mode.

## 10. Open product decisions

The product decisions previously listed here (benchmark definition and scope,
sample-size gate, Panel Score weights, pending handling) were settled in October
2026 and are recorded in `FUNCTIONAL_SPEC.md`. In short: the benchmark is a
true median Pass Rate per round (PRMedian), panelists under 5 interviews in a
round are left out of it, the 40/25/25/10 Panel Score weights and 5-interview low
sample marker stay, and pending candidates are excluded from Hit Ratio by
default.

Still open, all waiting on other teams:

- **Mailbox access** — how Panelytics connects to its mailbox (for example
  Microsoft Graph or IMAP) and the mailbox address. Owner: IT and Security.
- **Director API** — endpoint, fields and authentication. Owner: the team
  that owns director data.
- **Weekly report** — exact format, arrival day, and who is alerted when a
  report does not arrive. Owner: Interview Ninja team.

The Panel Score weights remain a proposal that has not been validated against
historical outcomes; a score should be read with its inputs by someone who
knows the bench before it drives a scheduling or coaching decision.

## 11. Risks & dependencies

> **Data governance.** Once this stores real candidate or panelist names and
> emails with any persistence, it is handling regulated personal data about
> individuals inside a Wissen product. Per firm policy, this needs a
> data-governance and retention conversation with IT/Security before any
> real (non-sample) data is loaded, and before persistence goes live for
> real. Today's Excel-upload path is in memory only, which limits but does
> not eliminate this exposure whenever a real workbook is used against a
> running instance.

- **No roles yet.** Any signed-in user can see every panelist's performance
  data. Role-based access (and SSO) must land before a wider rollout, not
  just before "production."
- **External dependencies for API mode.** The weekly Interview Ninja report
  (or API), the Panelytics mailbox, Zoho API access and the director API are
  not yet confirmed; API-mode timing depends on all of them.
- **Mailbox handles candidate data.** The weekly report attachment contains
  candidate and panelist details, so the mailbox, its credentials and the
  stored attachments need the same data-governance review as the database.
- **Panel Score weights** could be over-trusted if presented without the "not
  yet validated" caveat. The UI shows the inputs in the popover and the Ratio
  Guide states the caveat.

## 12. Success metrics (for the product itself)

- **Adoption:** panel leads use Panelytics instead of manually reading the
  raw workbook; measurable once usage telemetry exists (Phase 5).
- **Trust:** Panel Scores and their inputs are referenced in real coaching and scheduling
  conversations without a panel lead needing to independently recompute the
  numbers by hand.
- **Time-to-insight:** time from "workbook received" to "director-level
  rollup available" drops from a manual spreadsheet exercise to a single
  upload.
- **Phase 3 outcome:** the scheduled report reaches its recipients
  automatically, weekly or monthly as configured, with zero silent failures
  (requires the failure alert in [ROADMAP.md](ROADMAP.md)).

## 13. References

- [FUNCTIONAL_SPEC.md](FUNCTIONAL_SPEC.md): source of truth for product behaviour.
- [PRD_RECRUITER_ANALYSIS.md](PRD_RECRUITER_ANALYSIS.md): recruiter analytics PRD.
- [PROCESS_GUIDE.md](PROCESS_GUIDE.md): how to use each feature.
- [TECHNICAL_DESIGN.md](TECHNICAL_DESIGN.md): architecture, API, plug-in points.
- [ROADMAP.md](ROADMAP.md): phases, report email design, open decisions.
- [archive/](archive/README.md): the original phased plan and early results-table spec.
- [README.md](../README.md): the master document.

This document was drafted with AI help from the code and the earlier PRD; a
Wissen reviewer should validate it before it is shared.
