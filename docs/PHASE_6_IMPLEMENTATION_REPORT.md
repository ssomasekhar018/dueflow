# DueFlow Phase 6 Implementation Report

**Date:** 2026-12-13  
**Scope:** Phase 6 – Automated Email Reminder Engine  
**Status:** Complete (subject to live Resend API key & PostgreSQL/Supabase configuration)

---

## 1. Email Architecture

- **Provider Integration (`server/src/services/email.service.ts`):**
  - Uses official `resend` SDK (`RESEND_API_KEY`, `RESEND_FROM_EMAIL`).
  - Validates recipient email addresses with Zod before sending.
  - Passes `idempotencyKey` (`dueflow-reminder-{id}-{retryCount}`) to prevent duplicate provider sends.
  - Fails explicitly with `503 EMAIL_NOT_CONFIGURED` if Resend credentials are missing or placeholders—never pretending an email was sent.
- **Deterministic Templates (`server/src/services/reminder-template.service.ts`):**
  - Supports 5 reminder stages:
    1. Upcoming due date – Friendly reminder
    2. 1 day overdue – Polite payment reminder
    3. 7 days overdue – Professional follow-up
    4. 14 days overdue – Firm reminder
    5. 30 days overdue – Final reminder
  - HTML-escapes all interpolated values (`escapeHtml`), formats currency/outstanding balance, includes the public invoice portal URL (`${PUBLIC_APP_URL}/invoice/${publicToken}`) and safe `http:`/`https:` payment link when available.

---

## 2. Scheduler & Worker Architecture

- **Scheduler (`server/src/services/reminder-scheduler.service.ts`):**
  - Queries `SCHEDULED` reminders where `approvedAt IS NOT NULL`, `sentAt IS NULL`, `sequence.isActive = true`, and `scheduledAt <= now` (or `nextRetryAt <= now`).
  - **Concurrent Worker Protection:** Atomically claims each reminder via `prisma.reminder.updateMany` setting `processingStartedAt` (with a 5-minute stale-lock recovery window).
  - **Eligibility Checks:** Automatically cancels/skips reminders if the invoice is `PAID`, `CANCELLED`, `DISPUTED`, or `DRAFT`, if remaining balance `<= 0`, if customer email is missing, or if another reminder for the same `(invoiceId, stage)` was already sent.
  - **Retries & Exponential Backoff:** Transient provider errors increment `retryCount` and schedule `nextRetryAt` with `baseBackoffMs * 2^(retryCount - 1)` up to `REMINDER_MAX_RETRIES` (default `3`), after which the reminder transitions to `FAILED` with `failureReason` recorded.
- **Persistent Worker (`server/src/workers/reminder.worker.ts`):**
  - Independent Node.js process (`npm run worker --prefix server` / `npm run worker:prod --prefix server`) with configurable polling (`REMINDER_POLL_INTERVAL_MS`, default `60000`ms), structured JSON logging, and graceful `SIGINT`/`SIGTERM` shutdown.

---

## 3. Reminder Lifecycle & API Endpoints

Lifecycle: `DRAFT → PENDING_APPROVAL → APPROVED → SCHEDULED → SENT` (with `PAUSED`, `FAILED`, and `CANCELLED` states).

| Method & Path | Operation |
|---|---|
| `GET /api/reminders/:id/preview` | Render deterministic email preview with live outstanding balance |
| `PATCH /api/reminders/:id/approve` | Explicitly approve (and optionally schedule) a reminder (`REMINDER_APPROVED` activity) |
| `PATCH /api/reminders/:id/pause` | Pause an approved/scheduled reminder (`REMINDER_PAUSED` activity) |
| `PATCH /api/reminders/:id/resume` | Resume a paused reminder (requires `approvedAt` or returns `409 REMINDER_NOT_APPROVED`) |
| `PATCH /api/reminders/:id/cancel` | Cancel an unsent reminder (`REMINDER_CANCELLED` activity) |

All endpoints enforce `requireAuth`, `requireBusiness`, and `invoice: { businessId }` ownership.

---

## 4. MCP & Dashboard Integration

- **MCP (`server/src/mcp/tools/get-invoice-activity.ts`):** `get_invoice_activity` now includes `approvedAt`, `deliveryStatus`, `retryCount`, `lastAttemptAt`, `failureReason`, and `providerMessageId` for each reminder. `update_reminder_sequence` remains restricted from activating or approving reminders (`403 REMINDER_ACTIVATION_FORBIDDEN`).
- **Dashboard (`client/src/pages/RemindersPage.tsx`, `SettingsPage.tsx`, `ActivityPage.tsx`):**
  - Added Preview modal, Approve, Edit, Pause, Resume, and Cancel actions, status filters (`PENDING_APPROVAL`, `APPROVED`, `SCHEDULED`, `PAUSED`, `SENT`, `FAILED`, `CANCELLED`), delivery/retry/failure columns, and business timezone selection (`Business.timezone`).

---

## 5. Tests & Verification

- `npm run build:client` (`tsc -b && vite build`): **PASS**
- `npm run build:server` (`tsc`): **PASS**
- `npm run lint --prefix client` (`oxlint`): **PASS** (`0` errors)
- `npm test` (`vitest run`): **PASS** — **7 test files passed (39 passed | 1 skipped)**:
  - `src/services/reminder-engine.test.ts`: **7 passed** (5 template stages + XSS escaping, missing Resend credentials `503`, mocked provider send + partial balance, concurrent worker claim skip, `PAID`/`CANCELLED`/`DISPUTED` eligibility skip, exponential backoff & `FAILED` exhaustion, explicit approval & unapproved resume block).
  - All Phase 1–5 tests (`api.test.ts`, `public-invoice.test.ts`, `payment.service.test.ts`, `server.test.ts`, `tools.test.ts`) passed without regression.
  - `src/mcp/database.test.ts`: **1 skipped** (PostgreSQL unreachable at `127.0.0.1:5432`).

---

## 6. Environment Requirements & Known Limitations

- **Required `server/.env` variables:** `DATABASE_URL`, `DIRECT_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `PUBLIC_APP_URL`, `REMINDER_POLL_INTERVAL_MS`, `REMINDER_MAX_RETRIES`.
- **Database Migration Pending:** Run `npm exec --prefix server -- prisma migrate dev --name init` once PostgreSQL/Supabase credentials are configured.
- **No Real Emails Sent in Tests:** All delivery tests use a mocked `EmailProvider`.
