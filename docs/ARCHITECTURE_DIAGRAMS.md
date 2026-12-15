# Panelytics — Architecture Diagrams

**Branch:** `feature-grid-ui-changes`
**Prepared:** 24 Sep 2026 · **Updated:** 7 Oct 2026
**Companion:** `docs/FUNCTIONAL_SPEC.md`, `docs/APPLICATION_DESIGN.md`, `docs/PRD_PANEL_ANALYTICS.md`
**Scope:** As-built, not target architecture (except where marked "target state")

This page has two levels. The **high-level section** is the system-context
view: major building blocks, not individual classes, useful for a first look
or a non-engineering audience. Everything after it is **low-level**: every
node is a real class, file, or endpoint that exists in the repository today,
not a conceptual placeholder. Where a node represents work that is not
actually wired up yet, it says so directly in the label rather than being
drawn the same way as a live path.

The diagrams are plain [Mermaid](https://mermaid.js.org/) and render
natively on GitHub and in most Markdown viewers.

---

## 1. High-level architecture

### 1.1 Current state — what is actually running

```mermaid
flowchart LR
  User["Panel lead or manager"]
  FE["Panelytics Web App, React and TypeScript"]
  BE["Panelytics API, Java, Spring Boot"]
  Mem["In-memory upload store, session only, cleared on restart"]
  DB[("H2 database, dev only, empty, resets on restart")]
  ZH["Zoho Recruit API, TechEd, optional per upload"]

  User -->|"uploads .xlsx workbook"| FE
  FE <-->|"REST, JSON"| BE
  BE --> Mem
  BE -.->|"fallback path, currently empty"| DB
  BE -.->|"only when Fetch TechEd from Zoho is ticked"| ZH
```

A handful of boxes and one dotted, unused fallback path. There is no
persistence and no auth. The only external integration is the optional
Zoho Recruit lookup for TechEd decisions during an upload; otherwise a
workbook upload is the entire data story.

### 1.2 Target state — from the production architecture plan

```mermaid
flowchart LR
  subgraph Sources["Data sources"]
    EX["Excel upload, session preview"]
    IN["Interview Ninja weekly report email, R1 and R2, future"]
    MB["Panelytics mailbox on the report distribution list, future"]
    ZH["Zoho Recruit API, TechEd, used by Excel upload today, scheduled pull future"]
    DIR["Director API, panelist to current director, future"]
  end

  subgraph Backend["Panelytics API, Java, Spring Boot"]
    ADAPT["Data source adapters"]
    DOMAIN["Domain core"]
    SCHED["Scheduler, monthly report job"]
    REPORT["Report engine, PDF and Excel"]
    AUTH["Auth and RBAC"]
  end

  DB[("PostgreSQL, interviews, candidates, panelists, directors, reports")]
  BLOB[("Blob storage, raw uploads, generated reports")]
  GRAPH["Microsoft Graph, sendMail"]
  FE["Panelytics Web App, React and TypeScript"]

  EX --> ADAPT
  IN -.future.-> MB
  MB -.future, append with duplicate check.-> ADAPT
  ZH -.future.-> ADAPT
  DIR -.future.-> ADAPT
  ADAPT --> DOMAIN
  DOMAIN --> DB
  DOMAIN --> BLOB
  SCHED --> REPORT
  REPORT --> DB
  REPORT --> GRAPH
  FE <--> Backend
  Backend <--> DB
```

Adapted from `panelytics_production_architecture_plan.md`, §2, and updated
for `docs/FUNCTIONAL_SPEC.md`. The adapter interface is the hinge: Excel
upload is the one real implementation today. R1/R2 data will arrive as a
weekly Interview Ninja Excel report emailed to a Panelytics mailbox, not
through an Interview Ninja API; the email adapter parses the attachment with
the Excel column rules and appends rows, skipping duplicates. TechEd comes
from the Zoho API (already available to Excel upload as an on-demand lookup)
and director mapping from a director API, whose details are still awaited;
until it exists every panelist is "Unassigned".

### 1.3 What the target state adds

| Building block | Today | Target |
|---|---|---|
| Database | H2, in-memory, empty | PostgreSQL, durable, actually populated |
| File storage | None | Blob storage for raw uploads and generated reports |
| Ingestion | Excel upload, with TechEd from the sheet or looked up in Zoho Recruit | Excel upload, plus the weekly Interview Ninja email report (R1/R2), a scheduled Zoho pull (TechEd) and the director API |
| Reporting | None | Scheduler plus report engine, emailed via Microsoft Graph |
| Auth | None, every endpoint open | Azure AD backed auth and role-based access |

---

## 2. Low-level: backend component diagram

Spring MVC controllers down through the framework-free domain core,
including the ingestion adapters and the persistence layer that exists but
is not currently being written to.

```mermaid
flowchart TB
  FEClient["Frontend: api/client.ts"]

  subgraph API["API layer, Spring MVC controllers"]
    UploadCtl["UploadController"]
    StatsCtl["StatsController"]
    PendingCtl["PendingController"]
    DirCtl["DirectorController"]
  end

  subgraph SVC["Service layer"]
    StatsSvc["StatsService"]
    Store["ExcelUploadStore, in-memory, session-scoped"]
    Period["PeriodResolver"]
  end

  subgraph DOMAIN["Domain core, zero framework dependencies"]
    RoundDet["RoundDetector"]
    ResultMap["ResultMapper"]
    SkillExt["SkillExtractor"]
    ProfileBuilder["CandidateProfileBuilder"]
    OutcomeResolver["FinalOutcomeResolver, tri-state outcome"]
    Aggregator["StatsAggregator"]
    IdentityRes["PanelistIdentityResolver"]
    GateRes["NextGateResolver"]
    StatusLabeler["ResultStatusLabeler"]
    SkillMapper["SkillDisplayNameMapper"]
  end

  subgraph INGEST["Ingestion adapters"]
    AdapterIf["DataSourceAdapter, interface"]
    ExcelAdapter["ExcelUploadAdapter, Apache POI, real and working"]
    NinjaAdapter["InterviewNinjaAdapter, stub, throws UnsupportedOperationException"]
    ZohoAdapter["ZohoAdapter, real, Zoho applications to TechEd rows"]
    ZohoClient["ZohoRecruitClient and ZohoTokenProvider, WebClient, parallel batches of 50"]
  end

  ZohoAPI[("Zoho Recruit API, external")]

  subgraph PERSIST["Persistence, written but not populated today"]
    Repos["Interview, Panelist, Director, UploadBatch repositories"]
    Entities["JPA entities"]
  end

  DB[("H2 in-memory dev DB / PostgreSQL target")]

  FEClient -->|"POST /api/uploads"| UploadCtl
  FEClient -->|"GET /api/stats"| StatsCtl
  FEClient -->|"GET /api/stats/rows"| StatsCtl
  FEClient -->|"GET /api/pending"| PendingCtl
  FEClient -->|"GET, POST /api/directors*"| DirCtl

  UploadCtl --> ExcelAdapter
  ExcelAdapter --> RoundDet
  ExcelAdapter --> ResultMap
  ExcelAdapter --> SkillExt
  ExcelAdapter --> Store
  ExcelAdapter -->|"techedFromZoho=true"| ZohoAdapter
  ZohoAdapter --> ZohoClient
  ZohoClient -->|"HTTPS, OAuth"| ZohoAPI

  AdapterIf -.implements.-> ExcelAdapter
  AdapterIf -.implements.-> NinjaAdapter
  AdapterIf -.implements.-> ZohoAdapter

  StatsCtl --> StatsSvc
  PendingCtl --> StatsSvc
  DirCtl --> Repos

  StatsSvc --> Period
  StatsSvc -->|"store has rows"| Store
  StatsSvc -->|"else, fallback"| Repos
  Repos --> Entities
  Entities --> DB

  Store --> ProfileBuilder
  Repos --> ProfileBuilder
  ProfileBuilder --> OutcomeResolver
  OutcomeResolver --> Aggregator
  Aggregator --> StatsSvc
  StatsSvc --> IdentityRes
  StatsSvc --> GateRes
  StatsSvc --> StatusLabeler
  StatsSvc --> SkillMapper
```

Read the dotted arrows as "implements." The persistence branch on the right
is fully wired but sits dormant: nothing in the current Excel-upload path
writes to it, so it only starts mattering once an adapter writes to the
database. `ZohoAdapter` is live but feeds the in-memory upload only.

## 3. Low-level: frontend component diagram

React Router down to the two files that do almost all of the work,
`DashboardPage.tsx` and `ResultsGrid.tsx`.

```mermaid
flowchart TB
  Routes["routes/index.tsx"]
  Navbar["Navbar, ThemeToggle"]
  Home["HomePage"]
  Landing["Hero, HeroVisual, RatioGuideModal"]
  Dash["DashboardPage.tsx"]
  Grid["ResultsGrid.tsx, ag-Grid table"]
  Client["api/client.ts"]
  Types["api/types.ts, mirrors backend DTOs"]
  Formula["utils/customRatio.ts"]
  Shared["utils/dashboardShared.ts"]
  ThemeProv["providers/theme-provider.tsx"]
  Backend["Backend API, see backend diagram"]

  Routes --> Navbar
  Routes --> Home
  Routes --> Dash
  Home --> Landing
  Dash --> Grid
  Dash --> Client
  Grid --> Client
  Client --> Types
  Grid --> Formula
  Dash --> Shared
  Grid --> Shared
  Navbar --> ThemeProv
  Client -->|"HTTP, JSON"| Backend
```

There is no external state-management library anywhere in the frontend;
`DashboardPage.tsx` and `ResultsGrid.tsx` hold all state locally with
`useState`/`useEffect`, and pass data down as props.

## 4. Sequence: workbook upload to dashboard render

The one fully real, end-to-end data path in the system today.

```mermaid
sequenceDiagram
  participant U as "User"
  participant FE as "DashboardPage.tsx"
  participant API as "api/client.ts"
  participant UC as "UploadController"
  participant EA as "ExcelUploadAdapter"
  participant ST as "ExcelUploadStore"
  participant SC as "StatsController"
  participant SS as "StatsService"
  participant AG as "StatsAggregator"
  participant GR as "ResultsGrid.tsx"

  U->>FE: drop .xlsx, optionally tick Fetch TechEd from Zoho, click Ingest File
  FE->>API: uploadWorkbook(file, sheet names, techedFromZoho)
  API->>UC: POST /api/uploads, multipart
  UC->>EA: parse workbook
  EA->>EA: RoundDetector, ResultMapper, SkillExtractor per row
  alt techedFromZoho
    EA->>EA: ZohoAdapter looks up the R1/R2 candidate emails in Zoho Recruit
  else
    EA->>EA: read the TechEd sheet
  end
  EA->>ST: replace(parsedRows)
  UC-->>API: UploadResponse, rowsExcluded
  API-->>FE: success
  FE->>API: fetchStats(groupBy, period, includePending)
  API->>SC: GET /api/stats
  SC->>SS: computeStats(range, dimensions, settings)
  SS->>ST: read rows, store has data
  SS->>SS: CandidateProfileBuilder, then FinalOutcomeResolver per candidate
  SS->>AG: aggregate(profiles, dimensions)
  AG-->>SS: AggregatedRow list
  SS-->>SC: aggregated result
  SC-->>API: AggregatedRowResponse list, JSON
  API-->>FE: rows
  FE->>GR: render(statsRows)
  GR->>GR: compute Verdict score per row, client side
```

The Verdict score shown in the grid is computed entirely in
`ResultsGrid.tsx` after the response lands; the backend never sees or
returns it today.

## 5. Sequence: row drill-down

What happens when a panel lead expands a panelist row to see the interviews
behind it.

```mermaid
sequenceDiagram
  participant U as "User"
  participant GR as "ResultsGrid.tsx"
  participant API as "api/client.ts"
  participant SC as "StatsController"
  participant SS as "StatsService"
  participant NG as "NextGateResolver"

  U->>GR: click a panelist row
  GR->>GR: toggleRowExpansion(rowKey)
  GR->>API: request row details
  API->>SC: GET /api/stats/rows
  SC->>SS: getInterviewDetails(panelist, interviewSets, round)
  SS->>SS: filter the matching InterviewRow list
  SS->>NG: resolve(row, profile, finalDecision) per interview
  NG-->>SS: NextGateStatus, cleared, not cleared, pending, or NA
  SS-->>SC: InterviewDetail list
  SC-->>API: InterviewDetailResponse list, JSON
  API-->>GR: details
  GR->>GR: render round breakdown and interview list as a full-width row
```

A candidate rejected at the current round resolves to `NA`, not `PENDING`,
which is what lets the UI show a dash instead of implying a next round is
still coming.

## 6. Status key

Rather than color-coding the diagrams (which can be lost in export or under
color-vision differences), every node that is not a fully live path says so
in its own label. Summarized here:

| Label wording | Meaning |
|---|---|
| No qualifier | Live: this class or endpoint runs in the current data path for an Excel upload. |
| "real and working" | Explicitly confirmed live, called out where it might otherwise be assumed stubbed (`ExcelUploadAdapter`). |
| "stub, throws UnsupportedOperationException" | Present in the codebase, implements the interface, but calling it fails on purpose. Phase 4 work. |
| "written but not populated today" | Fully implemented (entities, repositories, migrations) but nothing in the current upload path writes to it. |

## 7. References

- `docs/FUNCTIONAL_SPEC.md`: source of truth for business rules and the
  agreed changes to build.
- `docs/APPLICATION_DESIGN.md`: the companion document this diagram set
  drops one level below (system overview, API reference, data model, build
  status).
- `docs/PRD_PANEL_ANALYTICS.md`: product scope and roadmap this architecture supports.
- `panelytics_production_architecture_plan.md`: the target-state
  architecture these diagrams are progressing toward.
