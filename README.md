# DueFlow

**Get paid without chasing.**

DueFlow is an accounts receivable, invoice management, and automated payment-reminder platform for freelancers, consultants, small businesses, and agencies. Business owners manage customers, invoices, payments, and reminder approvals in a React SaaS dashboard or through Claude via the Model Context Protocol (MCP). DueFlow persists all records in Supabase PostgreSQL, hosts token-secured public customer invoice portals, and delivers approved reminder emails independently via a persistent background worker.

> **Claude is the brain. DueFlow is the body.** DueFlow never calls an LLM or AI API internally.

---

## Core Capabilities

- **Workspace & Multi-Tenant Isolation:** Supabase Auth (email/password), business profile with configurable currency & IANA timezone, and strict per-business data isolation across all REST and MCP endpoints.
- **Invoice & Payment Integrity:** Full CRUD, search/filtering/pagination, `Prisma.Decimal(12, 2)` monetary precision, enforced status transitions (`DRAFT`, `PENDING`, `PARTIALLY_PAID`, `PAID`, `OVERDUE`, `DISPUTED`, `CANCELLED`), and duplicate `transactionReference` protection.
- **Public Customer Invoice Portal (`/invoice/:token`):** Cryptographically random `publicToken` access with no customer login required, sanitized external `Pay Now` links, future payment-promise submissions, and invoice dispute reporting.
- **Automated Email Reminder Engine:** Explicit owner-approval workflow (`DRAFT → PENDING_APPROVAL → APPROVED → SCHEDULED → SENT`, plus `PAUSED`, `FAILED`, `CANCELLED`), deterministic 5-stage HTML/text templates, Resend delivery, exponential-backoff retries, and atomic database locks for concurrent worker safety.
- **Remote MCP Server (`/mcp`):** Official `@modelcontextprotocol/sdk` Streamable HTTP endpoint supporting both Supabase user JWTs and dedicated `DUEFLOW_MCP_API_KEY` Bearer authentication, sharing the exact same PostgreSQL database and business services as the REST API.

---

## Architecture

```text
┌──────────────────────────┐        HTTPS / REST        ┌────────────────────────────────┐
│   React SPA (Vercel)     │ ─────────────────────────▶ │  Express API + MCP (Render)    │
│   /dashboard, /invoices  │                            │  /api/*  &  POST /mcp          │
│   /invoice/:token        │ ◀───────────────────────── │  Helmet, CORS, Rate Limiting   │
└──────────────────────────┘                            └───────────────┬────────────────┘
                                                                        │
┌──────────────────────────┐     Streamable HTTP        ┌───────────────▼────────────────┐
│   Claude / MCP Client    │ ──── Bearer Token ────────▶│   Supabase PostgreSQL + Auth   │
└──────────────────────────┘                            └───────────────▲────────────────┘
                                                                        │
┌──────────────────────────┐                                            │
│  Resend (Email Delivery) │ ◀──── Background Worker (Render) ──────────┘
└──────────────────────────┘       npm run worker:prod (atomic polling)
```

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui, Lucide React, React Router, `@supabase/supabase-js` |
| **Backend & MCP** | Node.js 20+, Express 5, TypeScript, Zod, Helmet, `express-rate-limit`, `@modelcontextprotocol/sdk` |
| **Database** | Supabase PostgreSQL, Prisma ORM (`6.19.3`) |
| **Email** | Resend (`resend`) |
| **Testing** | Vitest, Supertest |

---

## Project Structure

```text
dueflow/
├── client/                     React + Vite SPA
│   ├── src/
│   │   ├── api/                Centralized fetch client & domain API modules
│   │   ├── components/         DashboardLayout, badges, modals, state blocks, shadcn/ui
│   │   ├── contexts/           AuthContext, ToastContext
│   │   ├── layouts/            MarketingLayout
│   │   ├── lib/                Supabase client, currency/date formatters
│   │   ├── pages/              Dashboard, Invoices, Customers, Reminders, Payments, Activity, Settings, PublicInvoice
│   │   ├── routes/             ProtectedRoute
│   │   └── types/              Shared API TypeScript types
│   ├── .env.example
│   └── vercel.json             SPA rewrites for /invoice/:token & dashboard routes
├── server/                     Express API, MCP Server & Background Worker
│   ├── prisma/
│   │   ├── schema.prisma       10 models, Decimal(12,2) financials, FK protections
│   │   └── migrations/0001_init/migration.sql
│   ├── src/
│   │   ├── config/             env, prisma, supabase
│   │   ├── constants/          Activity types
│   │   ├── controllers/        REST & public portal controllers
│   │   ├── e2e/                16-step end-to-end workflow test
│   │   ├── lib/                Errors, money, dates, pagination, tokens, business rules
│   │   ├── mcp/                Streamable HTTP server, auth, Zod schemas, 5 tools
│   │   ├── middleware/         JWT auth, Zod validation, error handler, structured logger
│   │   ├── routes/             Express routers (/api/*)
│   │   ├── services/           Shared domain services, email & reminder scheduler
│   │   ├── types/              Express & API types
│   │   ├── validators/         Zod request validators
│   │   └── workers/            Persistent reminder worker (reminder.worker.ts)
│   ├── .env.example
│   ├── railway.toml            API + MCP service manifest
│   └── railway.worker.toml     Worker service manifest
├── docs/                       Phase audits, implementation reports & deployment guide
└── package.json                Root workspace scripts
```

---

## Local Development

### Prerequisites
- Node.js 20+ and npm
- A Supabase project (PostgreSQL + Auth)
- A Resend account (for sending reminder emails)

### 1. Install Dependencies
```bash
npm run install:all
```

### 2. Configure Environment Variables
Copy the example files and populate your credentials locally (`.env` files are excluded by `.gitignore` and must never be committed):

```bash
copy client\.env.example client\.env
copy server\.env.example server\.env
```

**Frontend (`client/.env` — public browser variables):**
- `VITE_API_URL` — Backend API origin without `/api` (local: `http://localhost:4000`)
- `VITE_SUPABASE_URL` — Supabase project URL
- `VITE_SUPABASE_ANON_KEY` — Supabase publishable/anon key

**Backend (`server/.env`):**
- `PORT`, `NODE_ENV` (`development` | `production`)
- `CLIENT_URL` / `CLIENT_ORIGIN` — Comma-separated allowed CORS origins
- `PUBLIC_APP_URL` — Public frontend origin used in reminder email portal links
- `DATABASE_URL` *(secret)* — PostgreSQL runtime connection string
- `DIRECT_URL` *(secret)* — Direct/session PostgreSQL connection string for Prisma migrations
- `SUPABASE_URL`, `SUPABASE_ANON_KEY` — Supabase project settings
- `SUPABASE_SERVICE_ROLE_KEY` *(secret)* — Server-only Supabase key
- `RESEND_API_KEY` *(secret)*, `RESEND_FROM_EMAIL` — Resend transactional email configuration
- `REMINDER_POLL_INTERVAL_MS` (`60000`), `REMINDER_MAX_RETRIES` (`3`)
- `DUEFLOW_MCP_API_KEY` *(secret)*, `DUEFLOW_MCP_BUSINESS_ID` — Dedicated Bearer API key and target business UUID for Claude Desktop / MCP connectors

### 3. Database Setup & Migrations
```bash
npm run prisma:validate
npm run prisma:generate
npm exec --prefix server -- prisma migrate deploy
```

### 4. Run Locally
```bash
npm run dev                     # Start frontend (:5173) and backend (:4000)
npm run dev:client              # Frontend only
npm run dev:server              # Backend API + /mcp only
npm run worker --prefix server  # Background email reminder worker
```

---

## Verification & Testing

```bash
npm run build:client            # Frontend TypeScript check + Vite production bundle
npm run build:server            # Backend TypeScript compilation
npm run lint --prefix client    # Frontend oxlint check
npm test                        # Backend Vitest suite (REST, MCP, E2E, financial & worker tests)
```

---

## MCP Integration (`/mcp`)

The Streamable HTTP MCP endpoint is mounted at `POST /mcp` and accepts `Authorization: Bearer <token>` using either:
- A dedicated `DUEFLOW_MCP_API_KEY` (scoped to `DUEFLOW_MCP_BUSINESS_ID`), or
- A Supabase user access JWT (scoped to the user's owned business).

| Tool | Purpose |
|---|---|
| `create_invoice_batch` | Batch-create 1–25 invoices, resolve/create customers, and optionally create stage-1 `DRAFT` reminders |
| `list_invoices` | Filter by status, search by invoice/customer, and paginate with exact `limit`/`offset` |
| `get_overdue_summary` | Calculate outstanding and overdue totals by currency and optional customer breakdown |
| `update_reminder_sequence` | Create or edit unsent `DRAFT` reminder stages (`isActive: true` is blocked to enforce owner approval) |
| `get_invoice_activity` | Retrieve activities, payments, promises, disputes, and reminder delivery history |

---

## Production Deployment

- **Frontend (Vercel):** Root directory `client`, build `npm run build`, output `dist` ([vercel.json](file:///c:/Users/somas/Documents/All%20Projects/dueflow/client/vercel.json)). Set `VITE_API_URL` to your backend origin (without `/api`).
- **Backend API & MCP (Render / Railway):** Root directory `server`, build `npm ci --include=dev && npm run prisma:generate && npm run build`, start `npm start`, health check `/api/health`.
- **Background Worker (Render / Railway):** Separate persistent service with root directory `server`, build `npm ci --include=dev && npm run prisma:generate && npm run build`, start `npm run worker:prod`.

For detailed step-by-step instructions and all environment variables, see [docs/PHASE_7_DEPLOYMENT_GUIDE.md](file:///c:/Users/somas/Documents/All%20Projects/dueflow/docs/PHASE_7_DEPLOYMENT_GUIDE.md).

---

## Documentation

- [docs/PHASE_1_TO_3_AUDIT.md](file:///c:/Users/somas/Documents/All%20Projects/dueflow/docs/PHASE_1_TO_3_AUDIT.md) — Foundation, REST API, and database audit
- [docs/PHASE_3_MCP_AUDIT.md](file:///c:/Users/somas/Documents/All%20Projects/dueflow/docs/PHASE_3_MCP_AUDIT.md) — MCP server and tool audit
- [docs/PHASE_4_IMPLEMENTATION_REPORT.md](file:///c:/Users/somas/Documents/All%20Projects/dueflow/docs/PHASE_4_IMPLEMENTATION_REPORT.md) — Frontend SaaS dashboard report
- [docs/PHASE_5_IMPLEMENTATION_REPORT.md](file:///c:/Users/somas/Documents/All%20Projects/dueflow/docs/PHASE_5_IMPLEMENTATION_REPORT.md) — Public customer invoice portal report
- [docs/PHASE_6_IMPLEMENTATION_REPORT.md](file:///c:/Users/somas/Documents/All%20Projects/dueflow/docs/PHASE_6_IMPLEMENTATION_REPORT.md) — Automated email reminder engine report
- [docs/PHASE_7_PRODUCTION_AUDIT.md](file:///c:/Users/somas/Documents/All%20Projects/dueflow/docs/PHASE_7_PRODUCTION_AUDIT.md) — Production readiness audit
- [docs/PHASE_7_DEPLOYMENT_GUIDE.md](file:///c:/Users/somas/Documents/All%20Projects/dueflow/docs/PHASE_7_DEPLOYMENT_GUIDE.md) — Deployment guide
- [docs/PHASE_7_IMPLEMENTATION_REPORT.md](file:///c:/Users/somas/Documents/All%20Projects/dueflow/docs/PHASE_7_IMPLEMENTATION_REPORT.md) — Phase 7 implementation report
