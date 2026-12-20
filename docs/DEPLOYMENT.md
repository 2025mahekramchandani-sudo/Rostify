# Setup and Deployment Guide

> **Status:** the repository is **deployment-ready** (build, start, env template
> and single-origin serving verified locally) but it has **not been deployed**
> to any hosting provider, and no CI/CD pipeline or container image is included.

## 1. Prerequisites

- Node.js **20+** and npm.
- MongoDB **6/7/8** reachable from the server — a local `mongod`, a Docker
  container, or MongoDB Atlas.
- Ports: `4000` (API; also serves the built SPA in production) and `5173` (Vite
  dev server only).

## 2. Environment files

Copy the templates; never commit `.env`.

```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```

`server/.env` (loaded from `server/.env` by `server/src/config/env.js`):

| Variable | Default / example | Notes |
| --- | --- | --- |
| `NODE_ENV` | `development` | Set `production` when deployed (enables Helmet CSP and `Secure` cookies). |
| `PORT` | `4000` | Host may inject its own `PORT`. |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/roster_intelligence` | Required in production. Use the Atlas SRV string there. |
| `MONGODB_URI_TEST` | `mongodb://127.0.0.1:27017/roster_intelligence_test` | Used only by the test suite; never point at the app database. |
| `JWT_SECRET` | dev-only fallback | **Must** be a long random string (32+ chars) in production. |
| `JWT_EXPIRES_IN` | `12h` | JWT and cookie lifetime. |
| `COOKIE_NAME` | `rostar_session` | httpOnly session cookie name. |
| `CLIENT_URL` | `http://localhost:5173` | Comma-separated allowed web origins for CORS. In a single-origin deployment set it to the public URL (e.g. `https://roster.example.com`). |
| `SEED_MANAGER_EMAIL` / `SEED_MANAGER_PASSWORD` | `manager@pvn.demo` / `Manager@123` | Seed login. **Override for any shared environment.** |
| `SEED_LEAD_PASSWORD` | `PodLead@123` | Password for the four seeded pod-lead accounts (`lead.alpha|bravo|charlie|delta@pvn.demo`). |
| `SEED_FORCE` | `false` | Set `true` once to wipe and rebuild the seeded collections. |

`client/.env`:

| Variable | Value | Notes |
| --- | --- | --- |
| `VITE_API_URL` | `/api` | Leave as `/api` for the Vite proxy (dev) and single-origin production build. Point to an absolute API URL only for a split client/API deployment (then the API's `CLIENT_URL` must match the client origin). |

## 3. Local development

```bash
npm run install:all      # installs root, server and client dependencies
# start MongoDB locally (or point MONGODB_URI at Atlas)
npm run seed             # idempotent demo dataset (current + next month)
npm run dev              # API on :4000 + Vite on :5173 (proxies /api → :4000)
```

Open `http://localhost:5173`, sign in with a demo account:

| Role | Email | Password |
| --- | --- | --- |
| Manager | `manager@pvn.demo` | `Manager@123` |
| Pod lead (Alpha) | `lead.alpha@pvn.demo` | `PodLead@123` |
| Pod lead (Bravo / Charlie / Delta) | `lead.bravo@…`, `lead.charlie@…`, `lead.delta@pvn.demo` | `PodLead@123` |

Seed notes:

- The dataset is date-relative: it builds the **current month** (published v1)
  and the **next month** (validated draft v1) around the date the seed runs.
  Re-run `npm run seed` if the database is more than a month old.
- The seed is idempotent: if data already exists it exits without duplicating.
  Use `SEED_FORCE=true npm run seed` (PowerShell: `$env:SEED_FORCE="true"; npm run seed`)
  to reset seeded collections.
- If `SEED_MANAGER_EMAIL` / `SEED_MANAGER_PASSWORD` / `SEED_LEAD_PASSWORD` are
  changed, update `server/.env` consistently and re-seed on a fresh database.

## 4. Tests and build

```bash
npm test             # server: 81 Vitest + Supertest tests (requires MongoDB)
npm run test:client  # client: 4 format/date helper tests
npm run build        # Vite production build → client/dist
```

## 5. Production deployment (single origin)

The Express server serves `client/dist` and falls back to `index.html` for
non-`/api` routes (`server/src/app.js`), so the SPA and API share one origin and
the httpOnly cookie works without cross-site configuration.

1. **Database:** create a MongoDB Atlas cluster (or managed MongoDB), a
   database user with read/write on `roster_intelligence`, and allow network
   access from the host (Atlas IP access list; restrict to the server's egress
   IP where possible).
2. **Environment:** on the host set `NODE_ENV=production`, a strong
   `JWT_SECRET`, `MONGODB_URI` (Atlas SRV string), `CLIENT_URL=https://<your-domain>`,
   and non-default `SEED_*` credentials. Set `PORT` if the platform requires it.
3. **Build:** run `npm run install:all` then `npm run build` in the build step so
   `client/dist` exists before the server starts.
4. **Seed once:** run `npm run seed` (ideally in a release task) against the
   production database to create the initial rules, org data, users and rosters.
   Change the seeded passwords immediately via **Settings → User accounts**
   (or create new accounts and disable the seeded ones).
5. **Start:** `npm start` (runs `node server/src/server.js`).
6. **Health check:** `GET /api/health` returns `{"status":"ok","time":"…"}`.
   Point the platform health check at this path.
7. **TLS:** terminate HTTPS at the platform load balancer / reverse proxy. In
   `NODE_ENV=production` the session cookie is `Secure`, so plain HTTP will not
   keep a login session. Also make sure the proxy forwards `X-Forwarded-*`
   (the app sets `trust proxy`).

Typical platform settings (Render/Railway/Fly/VM are all equivalent):

- Build command: `npm run install:all && npm run build`
- Start command: `npm start`
- Node version: 20+

Nginx reverse-proxy sketch for a VM:

```nginx
server {
  listen 443 ssl;
  server_name roster.example.com;
  # ssl_certificate ...;
  location / {
    proxy_pass http://127.0.0.1:4000;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_set_header X-Forwarded-Proto $scheme;
  }
}
```

## 6. Split-origin deployment (optional)

If the SPA is hosted on a static CDN and the API elsewhere:

- Build the client with `VITE_API_URL=https://api.example.com/api`.
- Set the API's `CLIENT_URL` to the exact client origin (comma-separated for
  multiple), so credentialed CORS allows it.
- The client fetch wrapper uses `credentials: 'include'`; the session cookie is
  `SameSite=Lax`, so the client and API should be same-site (subdomains of the
  same registrable domain) over HTTPS.

## 7. Operations notes

- **Login rate limit:** 30 attempts per 15 minutes per IP (disabled in tests).
- **Audit trail:** every operational mutation writes an `AuditLog` entry
  (visible under Reports → Audit trail for managers).
- **Backups:** back up the MongoDB database; published rosters are immutable
  snapshots, so point-in-time restores preserve published history.
- **Helmet/CSP:** CSP is enabled in production; all assets are served from the
  same origin, and no external fonts/scripts are referenced.
- **No secrets in the repo:** `.gitignore` excludes `server/.env`, `client/.env`,
  `node_modules`, `client/dist` and logs.

## 8. Deployment checklist

- [x] `npm run build` succeeds and `npm start` serves the SPA + API on one port
- [x] `GET /api/health` returns 200
- [x] `.env.example` files cover every variable used by the code
- [x] Secrets are read from environment variables (no hardcoded connection strings)
- [x] Seed is idempotent and credentials are env-driven
- [x] Production cookie/CORS/Helmet settings exist in code
- [ ] Actual hosting provisioned and deployed — **not done**
- [ ] Live domain, HTTPS certificate and uptime monitoring — **not done**
- [ ] Rotated production credentials and backup schedule — **operator task**
