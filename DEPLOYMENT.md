# Deploying Panelytics

**Audience:** whoever builds, deploys or operates Panelytics. Start at the
[master document](README.md) for the other documents; day-to-day administrator tasks
(refreshing data, adding users) are also in [docs/PROCESS_GUIDE.md](docs/PROCESS_GUIDE.md#11-administrator-processes).

Panelytics ships as **one container image**: Spring Boot serves the React
frontend and the `/api` endpoints from the same origin. Everything is
configured through environment variables, and the image holds no secrets.

> **Before deploying anywhere:** host Panelytics only on infrastructure
> approved by Wissen IT/Security (the plan assumes Wissen's Azure
> subscription). The app processes candidate and panelist data, so it must
> not go on a personal or free-tier cloud account.

## 1. Build the image

From the repo root:

```bash
docker build -t panelytics .
```

The build compiles the frontend (`npm ci && npm run build`), copies
`frontend/dist` into the backend's static resources, packages the jar and
produces a small JRE image that runs as a non-root user. Tests aren't run
during the image build; CI runs them (`.github/workflows/ci.yml`).

## 2. Create sign-in accounts

There is no default account, and the app refuses to start if
`PANELYTICS_USERS` is empty or any account uses the local-development admin
password from `application-dev.yml`. Accounts are `username:bcrypt-hash` pairs in
`PANELYTICS_USERS`. To generate a hash (the image prompts for the password
without echoing it):

```bash
docker run --rm -it panelytics hash-password
# or, without Docker:  java -jar backend/target/panelytics-backend.jar hash-password
```

Passwords must be at least 12 characters. Several accounts are separated by
commas:

```
PANELYTICS_USERS=alice:$2a$12$...,bob:$2a$12$...
```

The login locks an account for 15 minutes after 5 consecutive failures. To
remove someone's access, take their entry out of `PANELYTICS_USERS` and
restart the app.

This is an interim login. [docs/ROADMAP.md](docs/ROADMAP.md) (phase 5) replaces it with
Azure AD / Entra ID single sign-on.

## 3. Configuration

| Variable | Required | Purpose |
|---|---|---|
| `PANELYTICS_USERS` | yes | Sign-in accounts (above). Empty stops the app from starting. |
| `PANELYTICS_REGISTRATION_ENABLED` | no | Default `false`. `true` shows "Create an account" on the login page; anyone with an email on the allowed domain can then sign up and sign in immediately. Accounts are stored in the database, so use Postgres, not the in-memory H2 default. |
| `PANELYTICS_REGISTRATION_DOMAIN` | no | Email domain allowed to register (default `wissen.com`). |
| `PANELYTICS_DEFAULT_WORKBOOK` | no | Workbook to load at startup so the dashboard isn't empty, e.g. `classpath:sample/sample_panel_stats.xlsx` (the bundled sample) or `file:/data/panel.xlsx`. Unset = start empty. Leave it unset in production unless everyone knows the numbers are sample data. |
| `PORT` | no | HTTP port inside the container (default `8080`). |
| `PANELYTICS_COOKIE_SECURE` | no | Default `true`. Set `false` only for plain-http local runs. |
| `PANELYTICS_SESSION_TIMEOUT` | no | Idle session timeout (default `2h`). |
| `PANELYTICS_CORS_ALLOWED_ORIGINS` | no | Only if a frontend on another origin calls this API. Not needed for the packaged image. |
| `ZOHO_CLIENT_ID`, `ZOHO_CLIENT_SECRET`, `ZOHO_REFRESH_TOKEN` | no | Only for "Fetch TechEd from Zoho". Without them that option fails with a clear message; everything else works. |
| `SPRING_DATASOURCE_URL` / `_USERNAME` / `_PASSWORD` | no | PostgreSQL connection. See [Database](#database) below. Unset = in-memory H2. |

Treat `PANELYTICS_USERS` and the `ZOHO_*` values as secrets: in Azure, store
them in Key Vault and reference them from the App Service settings. Never put
them in `application.yml` or in source control.

## 4. Run locally (production image)

```bash
cp .env.example .env      # fill in PANELYTICS_USERS (keep the single quotes)
docker compose up --build
```

Open http://localhost:8080 and sign in.

## 5. Deploy (Azure App Service for Containers)

1. Push the image to the team's Azure Container Registry.
2. Create a Linux App Service that runs that image, with **one instance**
   (see "Limitations").
3. Under App settings, set `WEBSITES_PORT=8080`, plus `PANELYTICS_USERS` and
   any `ZOHO_*` values as Key Vault references.
4. Set the health check path to `/actuator/health/readiness`.
5. Turn on "HTTPS only". The app trusts the platform's `X-Forwarded-*`
   headers, so its secure cookies and HSTS work behind the TLS proxy.

Any container host that sets `PORT` or routes to 8080 works the same way.
The only endpoint open without signing in is `/actuator/health` (with
`/liveness` and `/readiness` probes).

## 6. Demo on Render (sample or pseudonymized data only)

Render is **not** a Wissen-approved environment. Use it only for demos
with `Book 35.xlsx` or pseudonymized workbooks, never real candidate data.
`render.yaml` at the repo root describes the service:

- free plan, Singapore region, built from `Dockerfile`, deployed from `dec-develop`;
- health check `/actuator/health/readiness`;
- `JAVA_TOOL_OPTIONS` tuned for the 512 MB free tier.

Tested locally under a 512 MB limit, three uploads of `Book 35.xlsx` peaked
at about 360 MB.

1. Generate a hash for a strong password (12+ characters):
   `docker run --rm -it panelytics hash-password`.
2. In Render, go to **New → Blueprint**, connect the GitHub repo and pick the
   branch that has `render.yaml`.
3. When Render asks for `PANELYTICS_USERS`, enter `username:<hash>` with no
   quotes, then select **Apply**.
4. Wait for the first build (about 5–10 minutes), then open the
   `https://panelytics-demo.onrender.com` URL and sign in.
5. Upload the workbook with sheet `R1_R2` and TechEd sheet `TechEd`.
   Leave "Fetch TechEd from Zoho" off; no `ZOHO_*` variables are set.

To take it down, **Suspend** or **Delete** the service in Render. Removing
`PANELYTICS_USERS` also blocks every sign-in. The free instance sleeps after
about 15 minutes idle: the next visit takes about a minute, and the upload and
sign-ins are lost.

## Database

By default the app uses an **in-memory H2 database** that is emptied on every restart. Today
it holds only self-registered accounts: Excel uploads are never written to it.

**PostgreSQL** is the store for anything that must survive a restart: self-registered
accounts now, and API-mode data and report history once they are built
([docs/ROADMAP.md](docs/ROADMAP.md)). To switch, set three variables; nothing else changes:

```
SPRING_DATASOURCE_URL=jdbc:postgresql://<host>:5432/panelytics
SPRING_DATASOURCE_USERNAME=<user>
SPRING_DATASOURCE_PASSWORD=<password>      # a secret: Key Vault in Azure
```

On startup Flyway creates or upgrades the schema. It picks the migration folder that matches
the database (`classpath:db/{vendor}`): `db/h2/` for H2 and `db/postgresql/` for PostgreSQL.
The two folders hold the same versions with dialect differences only, so **a new migration
must be added to both, with the same version number**, and a migration already applied to a
real database must never be edited. The PostgreSQL edition was checked against PostgreSQL 16
on 23 Dec 2026: all migrations applied and self-registration stored and signed in.

In Azure use Azure Database for PostgreSQL (flexible server) with TLS on
(`?sslmode=require` on the URL), a dedicated database user, and backups enabled.

## What the app enforces

- Every `/api/**` endpoint requires a signed-in session; an unauthenticated
  call gets `401` and the UI shows the login page.
- The session cookie (`PANELYTICS_SESSION`) is `HttpOnly`, `SameSite=Lax` and
  `Secure`. The session ID changes at sign-in.
- CSRF protection on every write (an `XSRF-TOKEN` cookie that comes back as an
  `X-XSRF-TOKEN` header).
- Content-Security-Policy, `X-Frame-Options: DENY`, `nosniff`, Referrer-Policy
  and Permissions-Policy headers. HSTS is sent on https.
- No stack traces or exception messages in error responses. Logs carry counts
  and statuses, never passwords, hashes or Zoho tokens.

## Limitations

- **Run a single instance.** Sessions, failed-login counts and the uploaded
  workbook (`ExcelUploadStore`) are held in memory. With two instances, users
  would be signed out at random and would see different data. A restart also
  signs everyone out and clears the current upload.
- **Uploads are shared by all users.** `ExcelUploadStore` holds one workbook
  for the whole process, by product decision. If two people upload, the second
  upload replaces the first for everyone.
- **Database.** With the default in-memory H2, self-registered accounts are
  lost on restart. Use PostgreSQL ([Database](#database)) wherever registration
  is on or data must persist.
- **Memory.** Size the container for at least 1 GB. Apache POI reads the whole
  workbook into memory, and the JVM uses 75% of the container's memory limit
  by default. Override the JVM flags with `JAVA_TOOL_OPTIONS`, as `render.yaml` does.
