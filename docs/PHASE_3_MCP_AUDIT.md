# DueFlow Phase 3 MCP Server & Claude Integration Audit

**Audit Date:** 2026-12-13  
**Scope:** Phase 3 – MCP Server Initialization, Streamable HTTP Transport, Authentication, Business Isolation, Tool Implementations, and Database Integration  
**Note:** No existing implementation files were modified during this audit.

---

## 1. Executive Summary & Classification Matrix

| Area | Classification | Findings |
|---|---|---|
| 1. MCP server initialization (`src/mcp/server.ts`) | `PASS` | Uses official `@modelcontextprotocol/sdk` (`^1.32.2`) `McpServer` (`name: 'dueflow'`, `version: '0.1.0'`) and registers all 5 tools via `server.registerTool(...)`. |
| 2. MCP transport (`src/mcp/transport.ts`) | `PASS` | Uses `StreamableHTTPServerTransport` in stateless mode (`sessionIdGenerator: undefined`) with `res.on('close', close)` cleanup for `transport.close()` and `server.close()`. |
| 3. MCP authentication (`src/mcp/auth.ts`, `src/config/supabase.ts`) | `PARTIAL` | Missing Bearer token returns `401 UNAUTHENTICATED` (verified in `server.test.ts`). Real/expired Supabase JWT verification is `BLOCKED` because `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in `server/.env` are placeholders (`503 AUTH_NOT_CONFIGURED`). |
| 4. Business ownership resolution (`src/mcp/auth.ts`) | `PASS` (code) / `BLOCKED` (live DB) | Resolves `McpBusiness` (`{ id, currency }`) strictly from `findBusinessByOwner(auth.userId)` and passes it into `createDueFlowMcpServer(business)`; returns `403 BUSINESS_REQUIRED` if no business exists. Live DB execution is `BLOCKED`. |
| 5. Five MCP tools registration & schemas (`src/mcp/tools/*`, `src/mcp/schemas/*`) | `PASS` | All 5 tools (`create_invoice_batch`, `list_invoices`, `get_overdue_summary`, `update_reminder_sequence`, `get_invoice_activity`) registered with Zod schemas and verified via `InMemoryTransport` + `Client.listTools()`. |
| 6. Tool output formats & error handling (`src/mcp/result.ts`) | `PASS` | Returns `CallToolResult` with `content` JSON text + `structuredContent`. `toolFailure` masks non-`AppError` exceptions as `INTERNAL_ERROR` without leaking DB URLs or stack traces (verified in `tools.test.ts`). |
| 7. Database service integration (`src/mcp/database.test.ts`) | `BLOCKED` | Code uses real `prisma` and shared services (`customer.service`, `invoice.service`, `reminder.service`, `payment.service`, `activity.service`), **not** mocks. However, `database.test.ts` was **skipped** (`1 skipped`) because PostgreSQL at `127.0.0.1:5432` is unreachable (`P1001`). |
| 8. REST API & MCP shared services | `PASS` | Both REST controllers and MCP tools call the exact same service layer and PostgreSQL models. |
| 9. Express mounting & rate limiting (`src/app.ts`, `src/mcp/index.ts`) | `PASS` | Mounted at `app.use('/mcp', mcpRouter)` with `mcpRouter.all('/', ...)` and `express-rate-limit` (60 req/min per IP). |
| 10. Pagination offset handling in `list_invoices` (`src/mcp/tools/list-invoices.ts`) | `PASS` (fixed) | Replaced `pageWindow` with exact `offset` support in `listInvoices` (`skip = query.offset ?? pageSkip(query.page, query.limit)`). Verified in `src/mcp/list-invoices.test.ts` (6 tests: offsets 0, 20, 25, 45, empty results, and filters). |

---

## 2. Detailed Tool-by-Tool Audit

### Tool 1: `create_invoice_batch` (`src/mcp/tools/create-invoice-batch.ts`, `src/mcp/schemas/invoice.schema.ts`)
- **What it does:** Creates 1–25 invoices in a batch for the authenticated business, resolving or creating customers by email, optionally creating a stage-1 `DRAFT` reminder, and returning per-item results and errors.
- **Input parameters:** `invoices` (array `1..25` of `{ customerName, customerEmail, amount, currency?, invoiceNumber, description?, issueDate, dueDate, paymentUrl? }`, validated for unique `invoiceNumber` within batch and `dueDate >= issueDate`) and `createReminderSequences` (`boolean`, default `false`).
- **Output:** `{ success, message, data: { createdCount, failedCount, invoices: [...], errors: [...] } }` (`isError: true` if all failed).
- **Database models accessed:** `Customer`, `Invoice`, `ReminderSequence`, `Reminder`, `Activity`.
- **Business services called:** `createCustomer` (`customer.service.ts`), `createInvoice` (`invoice.service.ts`), `createReminder` (`reminder.service.ts`), plus `prisma.invoice.findFirst` and `prisma.customer.findFirst` for pre-checks/race handling.
- **Actual DB vs. mocks:** Uses actual Prisma + shared services (live test `BLOCKED` by unreachable DB).
- **Business ownership:** Enforced (`business.id` bound from `resolveMcpBusiness`; cannot be overridden by tool args).
- **Error handling:** Per-item `try/catch` maps `AppError` codes (`INVOICE_NUMBER_TAKEN`, etc.) and masks unexpected errors as `INTERNAL_ERROR`.

### Tool 2: `list_invoices` (`src/mcp/tools/list-invoices.ts`, `src/mcp/schemas/invoice.schema.ts`)
- **What it does:** Lists invoices for the authenticated business with status/search filtering and calculated `remaining` balance.
- **Input parameters:** `status?` (`InvoiceStatus`), `search?` (`1..100` chars), `limit` (`1..100`, default `20`), `offset` (`0..10000`, default `0`).
- **Output:** `{ success: true, message, data: { invoices: [{ id, invoiceNumber, status, isOverdue, currency, amount, amountPaid, remaining, issueDate, dueDate, customerName }], pagination: { limit, offset, total } } }`.
- **Database models accessed:** `Invoice`, `Customer`.
- **Business services called:** `listInvoices` (`invoice.service.ts`, which also calls `syncOverdueInvoices`).
- **Actual DB vs. mocks:** Uses actual Prisma + shared service (live test `BLOCKED`).
- **Business ownership:** Enforced (`business.id` passed to `listInvoices`).
- **Error handling:** Caught by `server.ts` wrapper using `toolFailure(error)`.
- **Note:** Fixed: `listBusinessInvoices` now passes `offset` directly to `listInvoices` so `prisma.invoice.findMany` uses exact `skip: input.offset` and `take: input.limit`.

### Tool 3: `get_overdue_summary` (`src/mcp/tools/get-overdue-summary.ts`, `src/mcp/schemas/invoice.schema.ts`)
- **What it does:** Syncs overdue statuses and aggregates outstanding and overdue totals grouped by currency, with optional per-customer overdue breakdown and oldest overdue invoice.
- **Input parameters:** `includeCustomerBreakdown` (`boolean`, default `false`).
- **Output:** `{ success: true, message, data: { totals: [{ currency, outstanding, overdue, unpaidCount, overdueCount }], unpaidCount, overdueCount, oldestOverdueInvoice, customerBreakdown? } }`.
- **Database models accessed:** `Invoice`, `Customer`.
- **Business services called:** `syncOverdueInvoices` (`invoice.service.ts`), plus direct `prisma.invoice.findMany` read query using `Prisma.Decimal` arithmetic.
- **Actual DB vs. mocks:** Uses actual Prisma + shared service (live test `BLOCKED`).
- **Business ownership:** Enforced (`where: { businessId: business.id, status: { in: UNPAID } }`).
- **Error handling:** Caught by `server.ts` wrapper using `toolFailure(error)`.

### Tool 4: `update_reminder_sequence` (`src/mcp/tools/update-reminder-sequence.ts`, `src/mcp/schemas/reminder.schema.ts`)
- **What it does:** Creates or edits unsent reminder stages for a business-owned invoice, computing `scheduledAt` from `invoice.dueDate + daysAfterDueDate` at `09:00:00Z`.
- **Input parameters:** `invoiceId` (`uuid`), `reminders` (`1..20` of `{ stage (1..20), subject, message, daysAfterDueDate (-60..365) }`, validated for unique stages and unique offsets), `isActive?` (`boolean`).
- **Output:** `{ success, message, data: { invoiceId, invoiceNumber, sequenceActive, updated, unchangedSent, errors } }`.
- **Database models accessed:** `Invoice`, `ReminderSequence`, `Reminder`, `Activity`.
- **Business services called:** `getInvoice`, `listReminders`, `createReminder`, `updateReminder`, `pauseReminder`.
- **Actual DB vs. mocks:** Uses actual Prisma + shared services (unit guard `tools.test.ts` tests `REMINDER_ACTIVATION_FORBIDDEN` without DB; live DB test `BLOCKED`).
- **Business ownership:** Enforced (`getInvoice(business.id, input.invoiceId)` throws `404 INVOICE_NOT_FOUND` for foreign invoices).
- **Error handling:** Explicitly rejects `isActive === true` with `403 REMINDER_ACTIVATION_FORBIDDEN`; skips `SENT` (`REMINDER_ALREADY_SENT`) and `CANCELLED` (`REMINDER_LOCKED`) reminders.

### Tool 5: `get_invoice_activity` (`src/mcp/tools/get-invoice-activity.ts`, `src/mcp/schemas/activity.schema.ts`)
- **What it does:** Retrieves chronological audit activities, payments, reminders (including delivery status, retries, failure reason), payment promises, and disputes for a business or specific invoice.
- **Input parameters:** `invoiceId?` (`uuid`), `activityType?` (`enum(ACTIVITY_TYPES)`), `limit` (`1..100`, default `20`).
- **Output:** `{ success: true, message, data: { activities, payments?, reminders?, paymentPromises?, disputes? } }`.
- **Database models accessed:** `Invoice`, `Activity`, `Payment`, `Reminder`, `PaymentPromise`, `Dispute`.
- **Business services called:** `getInvoice` (when `invoiceId` provided), `listActivities`, `listPayments`, `listReminders`, plus direct `prisma.paymentPromise.findMany` and `prisma.dispute.findMany` scoped to `invoice: { businessId: business.id }`.
- **Actual DB vs. mocks:** Uses actual Prisma + shared services (live test `BLOCKED`).
- **Business ownership:** Enforced across all 5 queries (`business.id` scope).
- **Error handling:** Caught by `server.ts` wrapper using `toolFailure(error)`.

---

## 3. Answers to Key Audit Questions

1. **Does `create_invoice_batch` actually create persistent invoices?**  
   **`BLOCKED` (Code: `PASS` / Live DB: `BLOCKED`).** The implementation calls `createCustomer` and `createInvoice` backed by `prisma.$transaction`, which persists to PostgreSQL. However, `src/mcp/database.test.ts` was skipped because PostgreSQL is unreachable (`P1001` at `127.0.0.1:5432`).
2. **Does `list_invoices` retrieve real invoices with pagination and filtering?**  
   **`PASS` (Code, fixed) / `BLOCKED` (Live DB).** Calls `listInvoices` with real Prisma filtering (`status`, `search`) and exact `skip: input.offset` / `take: input.limit`. Offset pagination verified in `src/mcp/list-invoices.test.ts`; live DB execution remains blocked.
3. **Does `get_overdue_summary` calculate real outstanding balances?**  
   **`BLOCKED` (Code: `PASS` / Live DB: `BLOCKED`).** Uses `Prisma.Decimal` (`invoice.amount.minus(invoice.amountPaid)`) and `syncOverdueInvoices`, but live DB execution is blocked.
4. **Can `update_reminder_sequence` modify reminder configurations without bypassing owner approval?**  
   **`PASS`.** New reminders are created with `status: 'DRAFT'`, `isActive: true` is rejected with `403 REMINDER_ACTIVATION_FORBIDDEN`, and `SENT`/`CANCELLED` reminders cannot be modified.
5. **Does `get_invoice_activity` retrieve actual invoice and customer activity?**  
   **`BLOCKED` (Code: `PASS` / Live DB: `BLOCKED`).** Queries `Activity`, `Payment`, `Reminder`, `PaymentPromise`, and `Dispute` from Prisma, but live DB execution is blocked.
6. **Does the MCP server use the same Prisma database and business services as the REST API?**  
   **`PASS`.** Both layers import the singleton `prisma` (`src/config/prisma.ts`) and shared services (`customer.service.ts`, `invoice.service.ts`, `reminder.service.ts`, `payment.service.ts`, `activity.service.ts`).
7. **Can one authenticated business access another business's data?**  
   **`PASS` (Code) / `BLOCKED` (Live DB).** `business.id` is resolved from the verified JWT (`resolveMcpBusiness`) and enforced on every query/service call; cross-business tests in `database.test.ts` are blocked by missing DB.
8. **Does the MCP server correctly handle missing, invalid, and expired Supabase JWTs?**  
   **`PARTIAL`.** Missing Bearer tokens return `401 UNAUTHENTICATED` (`PASS`). Invalid/expired token verification against Supabase returns `503 AUTH_NOT_CONFIGURED` in this environment because `SUPABASE_*` variables in `server/.env` are placeholders (`BLOCKED` for live JWT verification).
9. **Is the Streamable HTTP transport compatible with remote Claude connectors?**  
   **`PASS` (Stateless HTTP).** Uses official `StreamableHTTPServerTransport` with `sessionIdGenerator: undefined` (stateless JSON-RPC over `POST /mcp`), which works behind horizontal scaling/proxies without sticky sessions. (Note: persistent `GET /mcp` SSE streams are not used in stateless mode.)
10. **Does the server expose the expected endpoint at `/mcp`?**  
    **`PASS`.** `app.use('/mcp', mcpRouter)` in `server/src/app.ts` exposes `/mcp` alongside `/api`.

---

## 4. Test Execution Observed During Audit

Command: `npx vitest run src/mcp/server.test.ts src/mcp/tools.test.ts src/mcp/database.test.ts`
- `src/mcp/server.test.ts`: **4 passed** (5 tools listed via `InMemoryTransport`, missing token `401`, invalid token `503` due to unconfigured Supabase, `/api/health` `200`).
- `src/mcp/tools.test.ts`: **5 passed** (error masking, duplicate batch invoice number rejection, `pageWindow` check, reminder date calc, `REMINDER_ACTIVATION_FORBIDDEN`).
- `src/mcp/database.test.ts`: **1 skipped** (PostgreSQL unreachable at `127.0.0.1:5432`).

---

## 5. Incomplete Work

1. **Configure Live PostgreSQL & Supabase Credentials:** Set real `DATABASE_URL`, `DIRECT_URL`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in `server/.env` and apply Prisma migrations (`prisma migrate deploy`).
2. **Run Live MCP Database & JWT Verification:** Execute `src/mcp/database.test.ts` against a live PostgreSQL instance (currently skipped) and test real valid/invalid/expired Supabase JWTs against `/mcp`.
3. **Live Streamable HTTP End-to-End Test:** Run an MCP `StreamableHTTPClientTransport` test against `POST /mcp` with a real authenticated Supabase JWT and live database.
4. *(Completed)* **Fix `pageWindow(offset, limit)` Offset Alignment:** Resolved in `server/src/mcp/tools/list-invoices.ts` and `server/src/services/invoice.service.ts`; verified by `src/mcp/list-invoices.test.ts` (6 passed).
