# panelytics-app

Java/Spring Boot + React rebuild of Panelytics. See `CLAUDE.md` for the
full orientation (architecture, what's verified, what's not built yet) —
this file is just the fast path to running things.

## Quick start

**Backend** (Java 21 + Maven required):

```bash
cd panelytics-backend
mvn clean test        # first run: confirms the build compiles end-to-end
mvn spring-boot:run   # starts on http://localhost:8080
```

**Frontend** (Node 18+ required), in a second terminal:

```bash
cd panelytics-frontend
npm install
npm run dev            # starts on http://localhost:5173
```

Open `http://localhost:5173`. If the backend isn't running yet, the UI
still works — it falls back to demo data and shows an orange banner
saying so.

## Using Claude Code in this repo

Open this `panelytics-app/` folder as your workspace root in VS Code and
run `claude` in the integrated terminal. `CLAUDE.md` gives Claude the
project context automatically; `.claude/settings.json` pre-approves the
common `mvn`/`npm`/`git` commands so it won't prompt for permission on
every one.

## More detail

- `CLAUDE.md` — architecture overview, what's verified vs. reviewed-only,
  conventions.
- `panelytics-backend/README.md` — endpoint table, what's compiled vs.
  not, next steps.
- `panelytics-frontend/README.md` — component structure, fixture-data
  fallback behavior, next steps.
- `../panelytics_production_architecture_plan.md` — the full phased plan
  (one level up, alongside `design.md` and `PANELYTICS_CONTEXT.md`).
