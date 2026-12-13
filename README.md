# DueFlow

**Get paid without chasing.**

DueFlow is an accounts receivable, invoice management, and automated payment-reminder SaaS for freelancers, consultants, small businesses, and agencies. Business owners manage customers, invoices, payments, and reminder approvals in the web workspace or through Claude via the Model Context Protocol (MCP). DueFlow persists all records in Supabase PostgreSQL, hosts token-secured public customer invoice portals, and delivers approved reminder emails independently via a persistent background worker.

> Claude is the brain. DueFlow is the body. DueFlow does not call any AI API.

---

## Main Features

- **Workspace & Authentication:** Supabase Auth (email/password), business profile & currency/timezone settings, and strict per-business data isolation.
- **Invoice & Customer Management:** Full CRUD, search/filtering/pagination, `Prisma.Decimal(12, 2)` financial precision, status lifecycle (`DRAFT`, `PENDING`, `PARTIALLY_PAID`, `PAID`, `OVERDUE`, `DISPUTED`, `CANCELLED`), and duplicate transaction-reference protection on payments.
- **Public Customer Invoice Portal (`/invoice/:token`):** Cryptographically random `publicToken` access without customer login, external `Pay Now` links, future payment-promise submission, and invoice dispute reporting.
- **Automated Email Reminder Engine:** Owner-approved reminder workflow (`DRAFT → PENDING_APPROVAL → APPROVED → SCHEDULED → SENT`), deterministic 5-stage HTML/text templates, Resend delivery, exponential backoff retries, and a persistent background worker.
- **MCP Server (`/mcp`):** Official `@modelcontextprotocol/sdk` Streamable HTTP endpoint authenticated by Supabase JWTs, sharing the exact same PostgreSQL database and business services as the REST API.

---

## Architecture

- **Frontend (`client/`):** React SPA deployed on Vercel (`client/vercel.json`).
- **Backend API & MCP (`server/src/server.ts`):** Express 5 REST API (`/api/*`) + Streamable HTTP MCP server (`/mcp`) deployed on Railway (`server/railway.toml`).
- **Background Worker (`server/src/workers/reminder.worker.ts`):** Persistent Node.js polling worker deployed as a separate Railway service (`server/railway.worker.toml`) sharing the same Supabase PostgreSQL database.

---

## Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, TypeScript, Vite, Tailwind CSS v4, shadcn/ui, Lucide React, React Router |
| Backend | Node.js 20+, Express 5, TypeScript, Zod, Helmet, `express-rate-limit` |
| Database | Supabase PostgreSQL, Prisma ORM (`6.19.3`) |
| Authentication | Supabase Auth (`@supabase/supabase-js`) |
| MCP | `@modelcontextprotocol/sdk` (`StreamableHTTPServerTransport`) |
| Email | Resend (`resend`) |
| Testing | Vitest, Supertest |

---

## Project Structure

```text
dueflow/
├── client/                     React + Vite frontend (Vercel)
│   ├── src/
│   │   ├── api/                Centralized API client & domain modules
│   │   ├── components/         Layout, badges, modals, state blocks, shadcn/ui
│   │   ├── contexts/           AuthContext, ToastContext
│   │   ├── layouts/            MarketingLayout
│   │   ├── lib/                Supabase client, currency/date formatters
│   │   ├── pages/              Dashboard, Invoices, Customers, Reminders, Payments, Activity, Settings, PublicInvoice
│   │   ├── routes/             ProtectedRoute
│   │   └── types/              Shared API TypeScript types
│   ├── .env.example
│   └── vercel.json
├── server/                     Express API, MCP server & worker (Railway)
│   ├── prisma/
│   │   ├── schema.prisma
│   │   └── migrations/0001_init/migration.sql
│   ├── src/
│   │   ├── config/             env, prisma, supabase
│   │   ├── constants/          Activity types
│   │   ├── controllers/        REST route handlers
│   │   ├── e2e/                End-to-end workflow tests
│   │   ├── lib/                Errors, money, dates, pagination, tokens, rules
│   │   ├── mcp/                MCP server, transport, auth, schemas, tools
│   │   ├── middleware/         Auth, validation, error handler, logger
│   │   ├── routes/             Express routers (/api/*)
│   │   ├── services/           Shared business logic & email/scheduler services
│   │   ├── types/              Request & API types
│   │   ├── validators/         Zod schemas
│   │   └── workers/            Persistent reminder worker
│   ├── .env.example
│   ├── railway.toml            Railway API + MCP service config
│   └── railway.worker.toml     Railway Reminder Worker service config
├── docs/                       Audit reports, phase reports & deployment guide
└── package.json                Root workspace scripts
```

---

## Local Installation

```bash
npm run install:all
```

---

## Environment Variable Setup

Copy the example files and fill in your credentials locally (`.env` files are excluded by `.gitignore` and must never be committed):

```bash
copy client\.env.example client\.env
copy server\.env.example server\.env
```

- **Client (`client/.env` — public browser variables):** `VITE_API_URL`, `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`.
- **Server (`server/.env`):** `PORT`, `NODE_ENV`, `CLIENT_URL`, `CLIENT_ORIGIN`, `PUBLIC_APP_URL`, `DATABASE_URL` *(secret)*, `DIRECT_URL` *(secret)*, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` *(secret)*, `RESEND_API_KEY` *(secret)*, `RESEND_FROM_EMAIL`, `REMINDER_POLL_INTERVAL_MS`, `REMINDER_MAX_RETRIES`.

---

## Database Migration Instructions

```bash
npm run prisma:validate
npm run prisma:generate
# Apply migrations to PostgreSQL:
npm exec --prefix server -- prisma migrate deploy
```

---

## Development & Test Commands

```bash
npm run dev                     # Run frontend (:5173) and backend (:4000)
npm run dev:client              # Run frontend only
npm run dev:server              # Run backend API only
npm run worker --prefix server  # Run background email reminder worker

npm run build:client            # TypeScript check + Vite production build
npm run build:server            # Backend TypeScript build
npm run lint --prefix client    # Frontend oxlint check
npm test                        # Run backend Vitest suite
```

---

## MCP Tools Overview (`/mcp`)

Authenticated via `Authorization: Bearer <supabase-jwt>` using Streamable HTTP transport:

1. `create_invoice_batch` — Batch-create invoices, resolve/create customers by email, optionally create draft reminders.
2. `list_invoices` — Filter, search, and paginate invoices with remaining balances.
3. `get_overdue_summary` — Aggregate outstanding/overdue totals and optional customer breakdown.
4. `update_reminder_sequence` — Edit unsent draft reminders without bypassing owner approval (`isActive: true` is forbidden).
5. `get_invoice_activity` — Retrieve activities, payments, promises, disputes, and reminder delivery history.

---

## Deployment Architecture

See [docs/PHASE_7_DEPLOYMENT_GUIDE.md](docs/PHASE_7_DEPLOYMENT_GUIDE.md) for step-by-step deployment instructions for:
- **Vercel:** Frontend (`client/`, `client/vercel.json`)
- **Railway (API Service):** `server/` using `/server/railway.toml` (`npm start`, healthcheck `/api/health`)
- **Railway (Worker Service):** `server/` using `/server/railway.worker.toml` (`npm run worker:prod`, 1 replica, no HTTP server)
- **Supabase:** PostgreSQL + Auth
- **Resend:** Verified domain transactional email delivery
