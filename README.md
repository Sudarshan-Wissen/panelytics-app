# Panelytics

**The master document.** Start here: what Panelytics is, how to run it, and a link to
every other document and to the code that matters.

Panelytics is Wissen's internal tool for analysing interview panels. It turns R1, R2 and
TechEd interview records into pass rates, a per-round peer benchmark (PRMedian), hit
ratios, a 0–100 Panel Score, recruiter conversion, and a list of candidates still waiting,
so delivery and talent leaders can see which panels, skills and recruiters need
attention. It reports numbers; it does not grade people.

| | |
|---|---|
| **Stack** | Java 21 + Spring Boot 3.3 backend, React 19 + TypeScript + Vite frontend, one Docker image |
| **Data today** | An Excel workbook upload (in memory), optionally with TechEd looked up in Zoho Recruit |
| **Data next** | API mode stored in PostgreSQL, and scheduled panel report emails (weekly or monthly) — see [ROADMAP.md](docs/ROADMAP.md) |
| **Sign-in** | Interim username/password; Entra ID single sign-on planned |

---

## 1. Documents

Read the one for your role first.

| Document | What it covers | Read it if you are |
|---|---|---|
| [docs/PROCESS_GUIDE.md](docs/PROCESS_GUIDE.md) | **How to use every feature**, step by step: sign-in, uploading data, each tab, Ratio Guide, custom columns, common workflows, administrator processes, troubleshooting | A user, a new team member, the administrator |
| [docs/FUNCTIONAL_SPEC.md](docs/FUNCTIONAL_SPEC.md) | **Source of truth for behaviour**: every rule, metric and formula, each Group By view, workbook columns, what was built and what is open | Anyone checking a number, changing a rule, or reviewing a change |
| [docs/PRD_PANEL_ANALYTICS.md](docs/PRD_PANEL_ANALYTICS.md) | Why panel analytics exists, users, scope, risks, success measures | Product owner, stakeholders |
| [docs/PRD_RECRUITER_ANALYSIS.md](docs/PRD_RECRUITER_ANALYSIS.md) | Requirements for Recruiter Stats: attribution, metrics, worked example, acceptance criteria | Product owner, talent-acquisition leads |
| [docs/TECHNICAL_DESIGN.md](docs/TECHNICAL_DESIGN.md) | Architecture and diagrams, where each rule lives, API reference, security, logging, **plug-in points for API mode, PostgreSQL and report emails** | Engineers |
| [docs/ROADMAP.md](docs/ROADMAP.md) | What is built, the agreed design for scheduled report emails, API mode stored in PostgreSQL, single sign-on, open decisions | Product owner, engineering lead |
| [DEPLOYMENT.md](DEPLOYMENT.md) | Building the image, accounts, configuration variables, PostgreSQL, Azure and demo hosting, limits | Whoever deploys or operates it |
| [backend/README.md](backend/README.md) | Running and testing the backend, sign-in, endpoints, Zoho client | Backend engineers |
| [frontend/README.md](frontend/README.md) | Running and building the frontend, its structure | Frontend engineers |
| [data/dataset_summary.md](data/dataset_summary.md) | What the invented sample workbook contains and which scenario covers which feature | Anyone demoing or testing |
| [demo/deck/README.md](demo/deck/README.md) | The HTML demo deck and its screenshots | Whoever presents a demo |
| [CLAUDE.md](CLAUDE.md) | Orientation and conventions for AI-assisted work in this repository | Engineers using Claude Code |
| [docs/archive/](docs/archive/README.md) | Superseded documents kept for history (original phased plan, early table spec, build log) | Rarely needed |

## 2. Run it locally

**Backend** (Java 21 and Maven), in one terminal:

```bash
cd backend
mvn spring-boot:run      # http://localhost:8080, dev profile, sample workbook loaded
```

The `dev` profile signs you in as `admin` / `admin@panelytics` and loads the invented
sample workbook. Outside `dev` there is no default account: set `PANELYTICS_USERS`
(see [DEPLOYMENT.md](DEPLOYMENT.md#2-create-sign-in-accounts)).

**Frontend** (Node 20.19+ or 22.12+), in a second terminal:

```bash
cd frontend
npm install
npm run dev              # http://localhost:5173, proxies /api to :8080
```

Open http://localhost:5173 and sign in. With the backend stopped the dashboard shows an
error; there is no offline demo data.

**Production:** one Docker image serves both. See [DEPLOYMENT.md](DEPLOYMENT.md).

**Checks before a change is merged:**

```bash
cd backend  && mvn test                       # all backend tests, including the panel regression test
cd frontend && npm run build && npm run lint  # type check, bundle, lint
```

## 3. Code map

### Backend — `backend/src/main/java/com/wissen/panelytics/`

| Area | Start here |
|---|---|
| Business rules (JDK only, fully tested) | [domain/](backend/src/main/java/com/wissen/panelytics/domain/) — [FinalOutcomeResolver](backend/src/main/java/com/wissen/panelytics/domain/FinalOutcomeResolver.java), [StatsAggregator](backend/src/main/java/com/wissen/panelytics/domain/StatsAggregator.java), [PassRateBenchmark](backend/src/main/java/com/wissen/panelytics/domain/PassRateBenchmark.java), [VerdictScorer](backend/src/main/java/com/wissen/panelytics/domain/VerdictScorer.java) (Panel Score), [RecruiterStatsAggregator](backend/src/main/java/com/wissen/panelytics/domain/RecruiterStatsAggregator.java) |
| Reading workbooks and sources | [ingestion/ExcelUploadAdapter](backend/src/main/java/com/wissen/panelytics/ingestion/ExcelUploadAdapter.java), [ingestion/DataSourceAdapter](backend/src/main/java/com/wissen/panelytics/ingestion/DataSourceAdapter.java) (API-mode plug-in), [ingestion/zoho/](backend/src/main/java/com/wissen/panelytics/ingestion/zoho/) |
| Services | [service/StatsService](backend/src/main/java/com/wissen/panelytics/service/StatsService.java), [service/RecruiterStatsService](backend/src/main/java/com/wissen/panelytics/service/RecruiterStatsService.java), [service/ExcelUploadStore](backend/src/main/java/com/wissen/panelytics/service/ExcelUploadStore.java) |
| REST API | [api/](backend/src/main/java/com/wissen/panelytics/api/) and [api/dto/](backend/src/main/java/com/wissen/panelytics/api/dto/) |
| Security and wiring | [config/SecurityConfig](backend/src/main/java/com/wissen/panelytics/config/SecurityConfig.java), [application.yml](backend/src/main/resources/application.yml) |
| Database (ready for API mode) | [persistence/](backend/src/main/java/com/wissen/panelytics/persistence/), [db/h2/](backend/src/main/resources/db/h2/) and [db/postgresql/](backend/src/main/resources/db/postgresql/) (same schema, one per database) |
| Tests | [backend/src/test/](backend/src/test/java/com/wissen/panelytics/) — the panel regression test pins every number for the sample workbook |

### Frontend — `frontend/src/`

| Area | Start here |
|---|---|
| Dashboard page | [pages/DashboardPage.tsx](frontend/src/pages/DashboardPage.tsx) |
| Panel Stats table | [pages/ResultsGrid.tsx](frontend/src/pages/ResultsGrid.tsx) |
| Recruiter Stats | [pages/RecruiterGrid.tsx](frontend/src/pages/RecruiterGrid.tsx), [pages/RecruiterKpiCards.tsx](frontend/src/pages/RecruiterKpiCards.tsx) |
| Pending Candidates | [pages/PendingTable.tsx](frontend/src/pages/PendingTable.tsx) |
| Ratio Guide and Custom column dialogs | [features/landing/components/RatioGuideModal.tsx](frontend/src/features/landing/components/RatioGuideModal.tsx), [CustomColumnModal.tsx](frontend/src/features/landing/components/CustomColumnModal.tsx) |
| API calls and types | [api/client.ts](frontend/src/api/client.ts), [api/types.ts](frontend/src/api/types.ts) |
| Formula engine, column help | [utils/customRatio.ts](frontend/src/utils/customRatio.ts), [utils/columnInfo.ts](frontend/src/utils/columnInfo.ts) |
| Design tokens | [styles/tokens.css](frontend/src/styles/tokens.css) |

### Elsewhere

| Path | What it is |
|---|---|
| [data/generate_sample_workbook.py](data/generate_sample_workbook.py) | Writes the invented sample workbook. Edit this, never the workbook |
| [Dockerfile](Dockerfile), [docker-compose.yml](docker-compose.yml), [render.yaml](render.yaml), [.github/workflows/ci.yml](.github/workflows/ci.yml) | Packaging, local container run, demo hosting, CI |
| [vanilla/](vanilla/), [panel_hit_ratio_tool.html](panel_hit_ratio_tool.html) | The original single-file prototypes. Reference only |

## 4. Data handling

- **Sample data is invented.** `sample_panel_stats.xlsx` uses comic-book character names and
  fictional clients. Use it for demos and tests.
- **`Book 35.xlsx` is a real export** and is restricted: never use it in demos, tickets, chats
  or unapproved tools, and never on the Render demo host.
- **Real data only in approved Wissen environments.** If real candidate data, a password or a
  secret is exposed by mistake, tell Security, Compliance and IT straight away and rotate any
  exposed secret.
- **Review.** Changes to metrics, rules or anything client-facing need a qualified Wissen
  reviewer before release. These documents were prepared with AI assistance from the code and
  should be validated by a reviewer before they are shared outside the team.
