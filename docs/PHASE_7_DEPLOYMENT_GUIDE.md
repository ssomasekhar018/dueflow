# DueFlow Phase 7 Deployment Guide

This guide covers production deployment of DueFlow across **Supabase** (Database & Auth), **Resend** (Email), **Railway** (two separate services: API + MCP Server, and Background Reminder Worker), and **Vercel** (Frontend).

---

## 1. Supabase Setup (Database & Auth)

1. Create a Supabase project.
2. In **Project Settings → Database**, copy:
   - **Session Pooler** (`port 5432`, `*.pooler.supabase.com`) → `DATABASE_URL` and `DIRECT_URL` (or **Transaction Pooler** `port 6543` with `?pgbouncer=true` for `DATABASE_URL` and **Direct** `port 5432` for `DIRECT_URL`).
3. In **Project Settings → API**, copy:
   - `Project URL` → `SUPABASE_URL` & `VITE_SUPABASE_URL`
   - Publishable key (`sb_publishable_...`) → `SUPABASE_ANON_KEY` & `VITE_SUPABASE_ANON_KEY`
   - Secret key (`sb_secret_...`) → `SUPABASE_SERVICE_ROLE_KEY` (**server only — never add to Vercel/frontend**)
4. In **Authentication → URL Configuration**, add your Vercel production URL (`https://your-app.vercel.app`) to **Site URL** and **Redirect URLs**.
5. Apply the initial Prisma migration against Supabase PostgreSQL:
   ```bash
   npm exec --prefix server -- prisma migrate deploy
   ```

---

## 2. Resend Setup (Transactional Email)

1. Create a Resend account and verify your sending domain (DKIM/SPF DNS records).
2. Create an API key (`RESEND_API_KEY`).
3. Set `RESEND_FROM_EMAIL` to a verified address on that domain (for example, `DueFlow <reminders@yourdomain.com>`).

---

## 3. Railway Setup – Two Separate Services from the Same Repository

Both backend services deploy from the **same GitHub repository** and share the **same Supabase PostgreSQL database** (`DATABASE_URL`), so reminders approved via the API/dashboard are picked up by the worker immediately.

In your Railway Project:
1. Click **New → GitHub Repo** to create **Service 1 (API + MCP)**.
2. Click **New → GitHub Repo** again (selecting the same repository) to create **Service 2 (Reminder Worker)**.
3. In each service's **Settings → Config-as-code**, set the exact config file path so the two services do not collide on `railway.toml`.

### Service 1: Backend API + MCP Server

- **Root Directory:** `server`
- **Config-as-code Path:** `/server/railway.toml`
- **Build Command:** `npm ci && npm run prisma:generate && npm run build`
- **Start Command:** `npm start`
- **Healthcheck Path:** `/api/health`
- **Public Networking:** Enabled (Generate Domain for REST `/api/*` and remote MCP `/mcp`)
- **Required Environment Variable Names:**
  - `NODE_ENV` (`production`)
  - `PORT` (`4000`, or Railway's injected `PORT`)
  - `CLIENT_URL` *(Vercel production URL, comma-separated if multiple)*
  - `PUBLIC_APP_URL` *(Vercel production URL)*
  - `DATABASE_URL`
  - `DIRECT_URL`
  - `SUPABASE_URL`
  - `SUPABASE_ANON_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY`

**Verify API Deploy & Logs:**
- In Railway **Deployments → View Logs**, look for the JSON log `{"event":"api_started","port":...,"nodeEnv":"production"}`.
- Verify health endpoint:
  ```bash
  curl https://your-api.up.railway.app/api/health
  ```
  Expected: `{"success":true,"message":"DueFlow API is running","timestamp":"..."}`

### Service 2: Background Reminder Worker

- **Root Directory:** `server`
- **Config-as-code Path:** `/server/railway.worker.toml`
- **Build Command:** `npm ci && npm run prisma:generate && npm run build`
- **Start Command:** `npm run worker:prod`
- **Replicas:** `1`
- **Public Networking:** Disabled (no HTTP server is started)
- **HTTP Healthcheck:** None (not configured in `railway.worker.toml`)
- **Required Environment Variable Names:**
  - `NODE_ENV` (`production`)
  - `DATABASE_URL`
  - `SUPABASE_URL`
  - `SUPABASE_SERVICE_ROLE_KEY` *(or `SUPABASE_ANON_KEY`)*
  - `PUBLIC_APP_URL` *(Vercel production URL for `/invoice/:token` links in emails)*
  - `RESEND_API_KEY`
  - `RESEND_FROM_EMAIL`
  - `REMINDER_POLL_INTERVAL_MS` *(optional, default `60000`)*
  - `REMINDER_MAX_RETRIES` *(optional, default `3`)*

**Why the Worker Must Remain a Persistent Running Service:**
- DueFlow sends approved reminder emails independently of Claude and without requiring a user's browser to stay open.
- `reminder.worker.ts` runs a continuous polling loop (`setInterval`) that atomically claims due `SCHEDULED` reminders in PostgreSQL (`processingStartedAt`), sends them through Resend, and handles exponential-backoff retries.

**Verify Worker Deploy & Logs:**
- In Railway **Deployments → View Logs**, confirm:
  - `DueFlow reminder worker started (poll interval: 60000ms)`
  - When due reminders are processed: `{"event":"reminder_worker_tick","scanned":...,"sent":...}`

---

## 4. Vercel Deployment – Frontend

1. Import the repository in Vercel and set **Root Directory** to `client`.
2. **Build Command:** `npm run build`
3. **Output Directory:** `dist`
4. `client/vercel.json` rewrites all SPA routes (`/dashboard`, `/invoice/:token`, `/login`, etc.) to `/index.html`.
5. **Environment Variable Names (Public):**
   - `VITE_API_URL` *(your Railway API service URL)*
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`

---

## 5. Connecting Claude to the Remote MCP Endpoint

- **Endpoint:** `https://your-api.up.railway.app/mcp` (Streamable HTTP transport)
- **Authentication:** `Authorization: Bearer <supabase-user-jwt>`
- **Available Tools:** `create_invoice_batch`, `list_invoices`, `get_overdue_summary`, `update_reminder_sequence`, `get_invoice_activity`
