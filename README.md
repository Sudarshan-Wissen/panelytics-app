# panelytics-app

Java/Spring Boot + React rebuild of Panelytics. See `CLAUDE.md` for the
full orientation (architecture, what's verified, what's not built yet) —
this file is just the fast path to running things.

## Quick start

**Backend** (Java 21 + Maven required). Every API call needs a signed-in
user, so first create a local account:

```bash
cd backend
mvn clean test        # first run: confirms the build compiles end-to-end
mvn -q -DskipTests package && java -jar target/panelytics-backend.jar hash-password
export PANELYTICS_USERS='yourname:<the hash it printed>'
mvn spring-boot:run   # starts on http://localhost:8080 (dev profile)
```

**Frontend** (Node 20.19+ or 22.12+ required), in a second terminal:

```bash
cd frontend
npm install
npm run dev            # starts on http://localhost:5173, proxies /api to :8080
```

Open `http://localhost:5173` and sign in. There is no demo-data fallback: a
backend that isn't running shows up as an error.

**Production:** one Docker image serves both. See `DEPLOYMENT.md`.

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
