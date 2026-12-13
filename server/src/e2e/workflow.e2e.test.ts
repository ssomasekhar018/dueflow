import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { Prisma } from '@prisma/client'
import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../lib/errors.js'

/**
 * End-to-End Business Workflow Test (Mocked Prisma / Supabase / EmailProvider).
 * Live PostgreSQL integration is covered separately by `src/mcp/database.test.ts` when DB is reachable.
 */

type Store = {
  users: Map<string, any>
  businesses: Map<string, any>
  customers: Map<string, any>
  invoices: Map<string, any>
  sequences: Map<string, any>
  reminders: Map<string, any>
  payments: Map<string, any>
  promises: Map<string, any>
  disputes: Map<string, any>
  activities: any[]
}

const store: Store = vi.hoisted(() => ({
  users: new Map(),
  businesses: new Map(),
  customers: new Map(),
  invoices: new Map(),
  sequences: new Map(),
  reminders: new Map(),
  payments: new Map(),
  promises: new Map(),
  disputes: new Map(),
  activities: [],
}))

const prismaMock = vi.hoisted(() => {
  const api: any = {
    user: {
      upsert: vi.fn(async ({ where, create, update }: any) => {
        const existing = store.users.get(where.id)
        const next = existing ? { ...existing, ...update } : { ...create, createdAt: new Date(), updatedAt: new Date() }
        store.users.set(where.id, next)
        return next
      }),
    },
    business: {
      findUnique: vi.fn(async ({ where }: any) => {
        for (const b of store.businesses.values()) {
          if ((where.ownerId && b.ownerId === where.ownerId) || (where.id && b.id === where.id)) return b
        }
        return null
      }),
      findFirst: vi.fn(async ({ where }: any) => {
        for (const b of store.businesses.values()) {
          if (b.id === where.id && b.ownerId === where.ownerId) return b
        }
        return null
      }),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: randomUUID(), phone: null, address: null, logoUrl: null, timezone: 'Asia/Kolkata', ...data, createdAt: new Date(), updatedAt: new Date() }
        store.businesses.set(row.id, row)
        return row
      }),
    },
    customer: {
      findFirst: vi.fn(async ({ where }: any) => {
        for (const c of store.customers.values()) {
          if (where.id && c.id !== where.id) continue
          if (where.businessId && c.businessId !== where.businessId) continue
          if (where.email && c.email !== where.email) continue
          return c
        }
        return null
      }),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: randomUUID(), ...data, createdAt: new Date(), updatedAt: new Date() }
        store.customers.set(row.id, row)
        return row
      }),
    },
    invoice: {
      findFirst: vi.fn(async ({ where }: any) => {
        for (const inv of store.invoices.values()) {
          if (where.id && inv.id !== where.id) continue
          if (where.businessId && inv.businessId !== where.businessId) continue
          if (where.invoiceNumber && inv.invoiceNumber !== where.invoiceNumber) continue
          const customer = store.customers.get(inv.customerId)
          return { ...inv, customer }
        }
        return null
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        for (const inv of store.invoices.values()) {
          if ((where.publicToken && inv.publicToken === where.publicToken) || (where.id && inv.id === where.id)) {
            const business = store.businesses.get(inv.businessId)
            const customer = store.customers.get(inv.customerId)
            const promises = [...store.promises.values()].filter((p) => p.invoiceId === inv.id)
            const disputes = [...store.disputes.values()].filter((d) => d.invoiceId === inv.id)
            return { ...inv, business, customer, paymentPromises: promises, disputes }
          }
        }
        return null
      }),
      create: vi.fn(async ({ data }: any) => {
        const row = {
          id: randomUUID(),
          amount: new Prisma.Decimal(data.amount),
          amountPaid: new Prisma.Decimal(0),
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
        }
        row.amount = new Prisma.Decimal(data.amount)
        row.amountPaid = new Prisma.Decimal(0)
        store.invoices.set(row.id, row)
        return { ...row, customer: store.customers.get(row.customerId) }
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const inv = store.invoices.get(where.id)
        const updated = { ...inv, ...data, updatedAt: new Date() }
        store.invoices.set(inv.id, updated)
        return { ...updated, customer: store.customers.get(updated.customerId) }
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0
        for (const [id, inv] of store.invoices.entries()) {
          if (where.id && inv.id !== where.id) continue
          if (where.businessId && inv.businessId !== where.businessId) continue
          if (where.status && inv.status !== where.status) continue
          store.invoices.set(id, { ...inv, ...data, updatedAt: new Date() })
          count += 1
        }
        return { count }
      }),
    },
    reminderSequence: {
      findUnique: vi.fn(async ({ where }: any) => {
        for (const s of store.sequences.values()) {
          if (s.invoiceId === where.invoiceId) return s
        }
        return null
      }),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: randomUUID(), ...data, createdAt: new Date(), updatedAt: new Date() }
        store.sequences.set(row.id, row)
        return row
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const seq = store.sequences.get(where.id)
        const next = { ...seq, ...data, updatedAt: new Date() }
        store.sequences.set(seq.id, next)
        return next
      }),
    },
    reminder: {
      findFirst: vi.fn(async ({ where }: any) => {
        for (const r of store.reminders.values()) {
          if (where.id && r.id !== where.id) continue
          if (where.invoiceId && r.invoiceId !== where.invoiceId) continue
          if (where.status && r.status !== where.status) continue
          if (where.NOT?.id && r.id === where.NOT.id) continue
          const inv = store.invoices.get(r.invoiceId)
          if (where.invoice?.businessId && inv?.businessId !== where.invoice.businessId) continue
          const seq = store.sequences.get(r.sequenceId)
          const business = store.businesses.get(inv.businessId)
          const customer = store.customers.get(inv.customerId)
          return { ...r, sequence: seq, invoice: { ...inv, business, customer } }
        }
        return null
      }),
      findMany: vi.fn(async ({ where }: any) => {
        const rows: any[] = []
        for (const r of store.reminders.values()) {
          const inv = store.invoices.get(r.invoiceId)
          if (where.invoice?.businessId && inv?.businessId !== where.invoice.businessId) continue
          if (where.invoiceId && r.invoiceId !== where.invoiceId) continue
          if (where.status && r.status !== where.status) continue
          const seq = store.sequences.get(r.sequenceId)
          if (where.sequence?.isActive !== undefined && seq?.isActive !== where.sequence.isActive) continue
          const business = store.businesses.get(inv.businessId)
          const customer = store.customers.get(inv.customerId)
          rows.push({ ...r, sequence: seq, invoice: { ...inv, business, customer } })
        }
        return rows
      }),
      count: vi.fn(async ({ where }: any) => {
        const list = await api.reminder.findMany({ where })
        return list.length
      }),
      create: vi.fn(async ({ data }: any) => {
        const row = {
          id: randomUUID(),
          approvedAt: null,
          pausedAt: null,
          sentAt: null,
          providerMessageId: null,
          deliveryStatus: null,
          retryCount: 0,
          nextRetryAt: null,
          lastAttemptAt: null,
          failureReason: null,
          processingStartedAt: null,
          ...data,
          createdAt: new Date(),
          updatedAt: new Date(),
        }
        store.reminders.set(row.id, row)
        const inv = store.invoices.get(row.invoiceId)
        const seq = store.sequences.get(row.sequenceId)
        const business = store.businesses.get(inv.businessId)
        const customer = store.customers.get(inv.customerId)
        return { ...row, sequence: seq, invoice: { ...inv, business, customer } }
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const r = store.reminders.get(where.id)
        const next = { ...r, ...data, updatedAt: new Date() }
        store.reminders.set(r.id, next)
        const inv = store.invoices.get(next.invoiceId)
        const seq = store.sequences.get(next.sequenceId)
        const business = store.businesses.get(inv.businessId)
        const customer = store.customers.get(inv.customerId)
        return { ...next, sequence: seq, invoice: { ...inv, business, customer } }
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        const r = store.reminders.get(where.id)
        if (!r || r.status !== where.status) return { count: 0 }
        store.reminders.set(r.id, { ...r, ...data })
        return { count: 1 }
      }),
    },
    payment: {
      findFirst: vi.fn(async ({ where }: any) => {
        for (const p of store.payments.values()) {
          if (where.transactionReference && p.transactionReference === where.transactionReference) return p
        }
        return null
      }),
      findMany: vi.fn(async ({ where }: any) => {
        const rows: any[] = []
        for (const p of store.payments.values()) {
          const inv = store.invoices.get(p.invoiceId)
          if (where.invoice?.businessId && inv?.businessId !== where.invoice.businessId) continue
          if (where.invoice?.id && inv?.id !== where.invoice.id) continue
          rows.push({ ...p, invoice: { invoiceNumber: inv.invoiceNumber, currency: inv.currency } })
        }
        return rows
      }),
      count: vi.fn(async ({ where }: any) => (await api.payment.findMany({ where })).length),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: randomUUID(), amount: new Prisma.Decimal(data.amount), ...data, createdAt: new Date() }
        row.amount = new Prisma.Decimal(data.amount)
        store.payments.set(row.id, row)
        const inv = store.invoices.get(row.invoiceId)
        return { ...row, invoice: { invoiceNumber: inv.invoiceNumber, currency: inv.currency } }
      }),
    },
    paymentPromise: {
      findMany: vi.fn(async ({ where }: any) => {
        const rows: any[] = []
        for (const p of store.promises.values()) {
          const inv = store.invoices.get(p.invoiceId)
          if (where.invoice?.businessId && inv?.businessId !== where.invoice.businessId) continue
          if (where.invoice?.id && inv?.id !== where.invoice.id) continue
          rows.push(p)
        }
        return rows
      }),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: randomUUID(), ...data, createdAt: new Date(), updatedAt: new Date() }
        store.promises.set(row.id, row)
        return row
      }),
    },
    dispute: {
      findMany: vi.fn(async ({ where }: any) => {
        const rows: any[] = []
        for (const d of store.disputes.values()) {
          const inv = store.invoices.get(d.invoiceId)
          if (where.invoice?.businessId && inv?.businessId !== where.invoice.businessId) continue
          if (where.invoice?.id && inv?.id !== where.invoice.id) continue
          rows.push(d)
        }
        return rows
      }),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: randomUUID(), ...data, createdAt: new Date(), updatedAt: new Date() }
        store.disputes.set(row.id, row)
        return row
      }),
    },
    activity: {
      findMany: vi.fn(async ({ where }: any) =>
        store.activities.filter(
          (a) =>
            (!where.businessId || a.businessId === where.businessId) &&
            (!where.invoiceId || a.invoiceId === where.invoiceId),
        ),
      ),
      count: vi.fn(async ({ where }: any) => (await api.activity.findMany({ where })).length),
      create: vi.fn(async ({ data }: any) => {
        const row = { id: randomUUID(), ...data, createdAt: new Date() }
        store.activities.unshift(row)
        return row
      }),
    },
    $transaction: vi.fn(async (fn: (tx: any) => Promise<unknown>) => fn(api)),
  }
  return api
})

const OWNER_A = { userId: '11111111-1111-4111-8111-111111111111', email: 'a@dueflow.test', fullName: 'Owner A' }
const OWNER_B = { userId: '22222222-2222-4222-8222-222222222222', email: 'b@dueflow.test', fullName: 'Owner B' }

vi.mock('../config/prisma.js', () => ({ prisma: prismaMock }))
vi.mock('../config/supabase.js', () => ({
  verifyAccessToken: vi.fn(async (token: string) => {
    if (token === 'valid-a') return OWNER_A
    if (token === 'valid-b') return OWNER_B
    throw new AppError(401, 'Invalid or expired token.', 'INVALID_TOKEN')
  }),
}))

import { app } from '../app.js'
import { createDueFlowMcpServer } from '../mcp/server.js'
import { processDueReminders } from '../services/reminder-scheduler.service.js'

describe('End-to-End Business Workflow (REST + MCP + Public Portal + Scheduler)', () => {
  beforeEach(() => {
    store.users.clear()
    store.businesses.clear()
    store.customers.clear()
    store.invoices.clear()
    store.sequences.clear()
    store.reminders.clear()
    store.payments.clear()
    store.promises.clear()
    store.disputes.clear()
    store.activities.length = 0
  })

  it('executes the complete 16-step workflow with business isolation and auth guards', async () => {
    // 1. Invalid & expired authentication rejected
    const unauth = await request(app).get('/api/businesses/me')
    expect(unauth.status).toBe(401)
    const expired = await request(app).get('/api/businesses/me').set('Authorization', 'Bearer expired')
    expect(expired.status).toBe(401)

    // 2. Business creation (Owner A & Owner B)
    const bizARes = await request(app)
      .post('/api/businesses')
      .set('Authorization', 'Bearer valid-a')
      .send({ businessName: 'Alpha Studio', email: 'billing@alpha.test', currency: 'INR' })
    expect(bizARes.status).toBe(201)
    const bizA = bizARes.body.data

    const bizBRes = await request(app)
      .post('/api/businesses')
      .set('Authorization', 'Bearer valid-b')
      .send({ businessName: 'Beta Studio', email: 'billing@beta.test', currency: 'INR' })
    expect(bizBRes.status).toBe(201)

    // 3. Customer creation
    const custRes = await request(app)
      .post('/api/customers')
      .set('Authorization', 'Bearer valid-a')
      .send({ name: 'ABC Technologies', email: 'accounts@abc.test' })
    expect(custRes.status).toBe(201)
    const customerId = custRes.body.data.id

    // 4 & 6. Invoice creation via REST (25,000 + publicToken generated)
    const invRes = await request(app)
      .post('/api/invoices')
      .set('Authorization', 'Bearer valid-a')
      .send({
        customerId,
        invoiceNumber: 'INV-E2E-1',
        amount: '25000.00',
        issueDate: '2026-12-01',
        dueDate: '2026-12-20',
      })
    expect(invRes.status).toBe(201)
    const invoiceId = invRes.body.data.id
    const publicToken = invRes.body.data.publicToken
    expect(publicToken).toMatch(/^[A-Za-z0-9_-]{43}$/)

    // Activate invoice to PENDING
    const activateRes = await request(app)
      .patch(`/api/invoices/${invoiceId}/status`)
      .set('Authorization', 'Bearer valid-a')
      .send({ status: 'PENDING' })
    expect(activateRes.status).toBe(200)

    // 5. MCP invoice creation
    const mcpServer = createDueFlowMcpServer({ id: bizA.id, currency: 'INR' })
    const mcpClient = new Client({ name: 'e2e-claude', version: '1.0.0' })
    const [ct, st] = InMemoryTransport.createLinkedPair()
    await mcpServer.connect(st)
    await mcpClient.connect(ct)

    const batchRes = await mcpClient.callTool({
      name: 'create_invoice_batch',
      arguments: {
        createReminderSequences: true,
        invoices: [
          {
            customerName: 'ABC Technologies',
            customerEmail: 'accounts@abc.test',
            amount: '5000.00',
            invoiceNumber: 'INV-MCP-1',
            issueDate: '2026-12-01',
            dueDate: '2026-12-25',
          },
        ],
      },
    })
    expect(batchRes.isError).toBe(false)

    // 7. Public invoice lookup
    const pubGet = await request(app).get(`/api/public/invoices/${publicToken}`)
    expect(pubGet.status).toBe(200)
    expect(pubGet.body.data.remaining).toBe('25000.00')

    // 8. Payment promise submission
    const futureDate = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10)
    const promiseRes = await request(app)
      .post(`/api/public/invoices/${publicToken}/payment-promise`)
      .send({ promisedDate: futureDate, customerNote: 'Paying next week' })
    expect(promiseRes.status).toBe(201)

    // 9. Invoice dispute -> DISPUTED
    const disputeRes = await request(app)
      .post(`/api/public/invoices/${publicToken}/dispute`)
      .send({ reason: 'Checking PO number' })
    expect(disputeRes.status).toBe(201)
    expect(store.invoices.get(invoiceId).status).toBe('DISPUTED')

    // Resolve dispute back to PENDING
    await request(app)
      .patch(`/api/invoices/${invoiceId}/status`)
      .set('Authorization', 'Bearer valid-a')
      .send({ status: 'PENDING' })

    // 10. Reminder creation (past scheduledAt so scheduler picks it up)
    const remRes = await request(app)
      .post('/api/reminders')
      .set('Authorization', 'Bearer valid-a')
      .send({
        invoiceId,
        stage: 1,
        subject: 'Reminder for {{invoiceNumber}}',
        message: 'Balance {{currency}} {{outstandingBalance}}',
        scheduledAt: new Date(Date.now() - 60_000).toISOString(),
      })
    expect(remRes.status).toBe(201)
    const reminderId = remRes.body.data.id

    // 11. Owner approval
    const approveRes = await request(app)
      .patch(`/api/reminders/${reminderId}/approve`)
      .set('Authorization', 'Bearer valid-a')
      .send({ scheduleImmediately: true })
    expect(approveRes.status).toBe(200)
    expect(approveRes.body.data.status).toBe('SCHEDULED')

    // 12 & 13. Scheduler execution & mocked email delivery
    const sendMock = vi.fn().mockResolvedValueOnce({ providerMessageId: 're_e2e_1' })
    const run = await processDueReminders({ emailProvider: { send: sendMock } })
    expect(run.sent).toBe(1)
    expect(sendMock).toHaveBeenCalledTimes(1)

    // 14 & 15. Partial + Full payment recording -> PARTIALLY_PAID -> PAID
    const pay1 = await request(app)
      .post('/api/payments')
      .set('Authorization', 'Bearer valid-a')
      .send({ invoiceId, amount: '10000.00', paymentMethod: 'UPI', transactionReference: 'UTR-E2E-1' })
    expect(pay1.status).toBe(201)
    expect(store.invoices.get(invoiceId).status).toBe('PARTIALLY_PAID')

    const pay2 = await request(app)
      .post('/api/payments')
      .set('Authorization', 'Bearer valid-a')
      .send({ invoiceId, amount: '15000.00', paymentMethod: 'UPI', transactionReference: 'UTR-E2E-2' })
    expect(pay2.status).toBe(201)
    expect(store.invoices.get(invoiceId).status).toBe('PAID')

    // 16. MCP retrieval of updated invoice activity
    const actRes = await mcpClient.callTool({
      name: 'get_invoice_activity',
      arguments: { invoiceId, limit: 50 },
    })
    const actPayload = JSON.parse((actRes.content[0] as { text: string }).text)
    expect(actPayload.success).toBe(true)
    const types = actPayload.data.activities.map((a: { activityType: string }) => a.activityType)
    expect(types).toContain('INVOICE_CREATED')
    expect(types).toContain('PAYMENT_PROMISED')
    expect(types).toContain('INVOICE_DISPUTED')
    expect(types).toContain('REMINDER_APPROVED')
    expect(types).toContain('REMINDER_SENT')
    expect(types).toContain('PAYMENT_RECORDED')
    expect(types).toContain('INVOICE_MARKED_PAID')

    // Business isolation: Owner B cannot access Owner A's invoice
    const foreign = await request(app)
      .get(`/api/invoices/${invoiceId}`)
      .set('Authorization', 'Bearer valid-b')
    expect(foreign.status).toBe(404)

    await mcpClient.close()
    await mcpServer.close()
  })
})
