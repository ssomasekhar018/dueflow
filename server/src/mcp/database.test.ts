import { Prisma } from '@prisma/client'
import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { prisma } from '../config/prisma.js'
import { decimalToString } from '../lib/money.js'
import { createInvoiceBatch } from './tools/create-invoice-batch.js'
import { getInvoiceActivity } from './tools/get-invoice-activity.js'
import { getOverdueSummary } from './tools/get-overdue-summary.js'
import { listBusinessInvoices } from './tools/list-invoices.js'
import { updateReminderSequence } from './tools/update-reminder-sequence.js'

const businessIds: string[] = []
const userIds: string[] = []

describe('MCP tools against PostgreSQL', () => {
  let ready = false

  beforeAll(async () => {
    try {
      await prisma.$queryRaw`SELECT 1`
      ready = true
    } catch {
      ready = false
    }
  }, 15_000)

  afterAll(async () => {
    try {
      if (ready && (businessIds.length > 0 || userIds.length > 0)) {
        await prisma.$transaction(
          async (tx) => {
            if (businessIds.length > 0) {
              await tx.payment.deleteMany({ where: { invoice: { businessId: { in: businessIds } } } })
              await tx.paymentPromise.deleteMany({
                where: { invoice: { businessId: { in: businessIds } } },
              })
              await tx.dispute.deleteMany({ where: { invoice: { businessId: { in: businessIds } } } })
              await tx.reminder.deleteMany({ where: { invoice: { businessId: { in: businessIds } } } })
              await tx.reminderSequence.deleteMany({
                where: { invoice: { businessId: { in: businessIds } } },
              })
              await tx.activity.deleteMany({ where: { businessId: { in: businessIds } } })
              await tx.invoice.deleteMany({ where: { businessId: { in: businessIds } } })
              await tx.customer.deleteMany({ where: { businessId: { in: businessIds } } })
              await tx.business.deleteMany({ where: { id: { in: businessIds } } })
            }
            if (userIds.length > 0) {
              await tx.user.deleteMany({ where: { id: { in: userIds } } })
            }
          },
          { maxWait: 5000, timeout: 15000 },
        )
      }
    } finally {
      await prisma.$disconnect()
    }
  }, 15_000)

  it('creates invoices, lists them, summarizes overdue balances, edits drafts, and blocks other businesses', async (context) => {
    if (!ready) {
      context.skip()
      return
    }

    const owner = await createOwner('Alpha Books')
    const other = await createOwner('Other Books')
    const invoiceNumber = `INV-${randomUUID().slice(0, 8)}`
    const created = await createInvoiceBatch(owner, {
      createReminderSequences: true,
      invoices: [
        {
          customerName: 'ABC Technologies',
          customerEmail: `accounts-${owner.id}@example.com`,
          amount: new Prisma.Decimal('25000.50'),
          currency: 'INR',
          invoiceNumber,
          description: 'Website development',
          issueDate: '2026-01-01',
          dueDate: '2026-01-10',
        },
      ],
    })

    const payload = readPayload(created)
    expect(payload.success).toBe(true)
    const invoices = payload.data?.invoices as { id: string; amount: string }[]
    expect(invoices).toHaveLength(1)
    expect(invoices[0]?.amount).toBe('25000.50')

    const stored = await prisma.invoice.findFirst({
      where: { id: invoices[0]?.id, businessId: owner.id },
    })
    expect(stored?.invoiceNumber).toBe(invoiceNumber)
    expect(decimalToString(stored?.amount ?? new Prisma.Decimal(0))).toBe('25000.50')

    const listed = readPayload(
      await listBusinessInvoices(owner, { search: invoiceNumber, limit: 20, offset: 0 }),
    )
    const listedInvoices = listed.data?.invoices as { invoiceNumber: string; remaining: string }[]
    expect(listedInvoices[0]?.invoiceNumber).toBe(invoiceNumber)
    expect(listedInvoices[0]?.remaining).toBe('25000.50')

    await prisma.invoice.update({
      where: { id: invoices[0]?.id },
      data: { status: 'PENDING', dueDate: new Date('2020-01-01') },
    })
    const summary = readPayload(await getOverdueSummary(owner, { includeCustomerBreakdown: true }))
    const totals = summary.data?.totals as { overdue: string; overdueCount: number }[]
    expect(totals.some((row) => row.overdue === '25000.50' && row.overdueCount >= 1)).toBe(true)

    const edited = readPayload(
      await updateReminderSequence(owner, {
        invoiceId: invoices[0]?.id ?? '',
        isActive: false,
        reminders: [
          {
            stage: 1,
            subject: 'Updated reminder',
            message: 'Please arrange the payment.',
            daysAfterDueDate: 3,
          },
        ],
      }),
    )
    expect(edited.success).toBe(true)
    const reminder = await prisma.reminder.findFirst({
      where: { invoiceId: invoices[0]?.id, stage: 1 },
    })
    expect(reminder?.status).not.toBe('SENT')
    expect(reminder?.subject).toBe('Updated reminder')
    expect(reminder?.status === 'DRAFT' || reminder?.status === 'PENDING_APPROVAL').toBe(true)

    const activity = readPayload(
      await getInvoiceActivity(owner, { invoiceId: invoices[0]?.id, limit: 20 }),
    )
    expect(activity.success).toBe(true)
    const events = activity.data?.activities as { activityType: string }[]
    expect(events.some((event) => event.activityType === 'INVOICE_CREATED')).toBe(true)

    await expect(
      getInvoiceActivity(other, {
        invoiceId: invoices[0]?.id,
        limit: 20,
      }),
    ).rejects.toMatchObject({
      statusCode: 404,
      code: 'INVOICE_NOT_FOUND',
    })
  }, 30_000)
})

async function createOwner(name: string): Promise<{ id: string; currency: string }> {
  const userId = randomUUID()
  userIds.push(userId)
  await prisma.user.create({
    data: { id: userId, email: `${userId}@dueflow.test`, fullName: name },
  })
  const business = await prisma.business.create({
    data: {
      ownerId: userId,
      businessName: name,
      email: `${userId}@business.dueflow.test`,
      currency: 'INR',
    },
  })
  businessIds.push(business.id)
  return { id: business.id, currency: business.currency }
}

function readPayload(result: { content: { type: string; text?: string }[] }): {
  success: boolean
  data?: Record<string, unknown>
  error?: { code: string }
} {
  const text = result.content.find((item) => item.type === 'text')?.text ?? '{}'
  return JSON.parse(text) as {
    success: boolean
    data?: Record<string, unknown>
    error?: { code: string }
  }
}
