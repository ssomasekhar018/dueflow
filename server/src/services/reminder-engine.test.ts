import { Prisma } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '../lib/errors.js'

const prismaMock = vi.hoisted(() => ({
  reminder: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
    updateMany: vi.fn(),
    update: vi.fn(),
  },
  reminderSequence: {
    update: vi.fn(),
  },
  activity: {
    create: vi.fn(),
  },
  $transaction: vi.fn(),
}))

prismaMock.$transaction.mockImplementation(async (fn: (tx: typeof prismaMock) => Promise<unknown>) =>
  fn(prismaMock),
)

vi.mock('../config/prisma.js', () => ({
  prisma: prismaMock,
}))

import { resendEmailProvider } from './email.service.js'
import { computeBackoffMs, processDueReminders } from './reminder-scheduler.service.js'
import { renderReminderEmail } from './reminder-template.service.js'
import { approveReminder, resumeReminder } from './reminder.service.js'

function makeCandidate(overrides: Record<string, unknown> = {}) {
  return {
    id: 'rem-1',
    sequenceId: 'seq-1',
    invoiceId: 'inv-1',
    stage: 2,
    subject: '',
    message: '',
    scheduledAt: new Date('2026-12-10T09:00:00.000Z'),
    approvedAt: new Date('2026-12-09T09:00:00.000Z'),
    sentAt: null,
    retryCount: 0,
    status: 'SCHEDULED',
    sequence: { id: 'seq-1', isActive: true, requiresApproval: true },
    invoice: {
      id: 'inv-1',
      businessId: 'biz-1',
      invoiceNumber: 'INV-6001',
      status: 'PARTIALLY_PAID',
      amount: new Prisma.Decimal('25000.00'),
      amountPaid: new Prisma.Decimal('10000.00'),
      currency: 'INR',
      dueDate: new Date('2026-12-09T00:00:00.000Z'),
      publicToken: '6QZZknUakOfgAROl3_c7AoaQmV_F3rrHWQR_mWt_m3Q',
      paymentUrl: 'https://pay.example.com/inv-6001',
      customer: { name: 'ABC <Corp>', email: 'accounts@abc.test' },
      business: {
        businessName: 'Alpha Studio',
        email: 'billing@alpha.test',
        phone: '+91 98765 43210',
        timezone: 'Asia/Kolkata',
      },
    },
    ...overrides,
  }
}

describe('Phase 6: Email Templates, Approval, and Reminder Scheduler', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    prismaMock.activity.create.mockResolvedValue({ id: 'act-1' })
  })

  it('renders deterministic templates for all 5 stages and escapes HTML', () => {
    for (const stage of [1, 2, 3, 4, 5]) {
      const rendered = renderReminderEmail({
        stage,
        businessName: 'Alpha <Studio>',
        businessEmail: 'billing@alpha.test',
        customerName: 'ABC <script>alert(1)</script>',
        invoiceNumber: 'INV-6001',
        amount: '25000.00',
        outstandingBalance: '15000.00',
        currency: 'INR',
        dueDate: '2026-12-09',
        publicToken: '6QZZknUakOfgAROl3_c7AoaQmV_F3rrHWQR_mWt_m3Q',
        paymentUrl: 'https://pay.example.com/inv-6001',
      })
      expect(rendered.subject).toContain('INV-6001')
      expect(rendered.html).not.toContain('<script>')
      expect(rendered.html).toContain('&lt;script&gt;')
      expect(rendered.text).toContain('INR 15000.00')
      expect(rendered.text).toContain('/invoice/6QZZknUakOfgAROl3_c7AoaQmV_F3rrHWQR_mWt_m3Q')
    }
  })

  it('fails clearly when Resend credentials are missing', async () => {
    await expect(
      resendEmailProvider.send({
        to: 'accounts@abc.test',
        subject: 'Reminder',
        html: '<p>Hi</p>',
        text: 'Hi',
      }),
    ).rejects.toMatchObject({
      statusCode: 503,
      code: 'EMAIL_NOT_CONFIGURED',
    } satisfies Partial<AppError>)
  })

  it('sends eligible partially paid reminder via mocked provider and displays remaining balance', async () => {
    const candidate = makeCandidate()
    prismaMock.reminder.findMany.mockResolvedValueOnce([candidate])
    prismaMock.reminder.updateMany.mockResolvedValueOnce({ count: 1 })
    prismaMock.reminder.findFirst.mockResolvedValueOnce(null)
    prismaMock.reminder.update.mockResolvedValueOnce({ id: 'rem-1', status: 'SENT' })

    const sendMock = vi.fn().mockResolvedValueOnce({ providerMessageId: 're_msg_123' })
    const summary = await processDueReminders({ emailProvider: { send: sendMock } })

    expect(summary).toEqual({
      scanned: 1,
      sent: 1,
      retrying: 0,
      failed: 0,
      skipped: 0,
      claimedSkipped: 0,
    })
    expect(sendMock).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'accounts@abc.test',
        idempotencyKey: 'dueflow-reminder-rem-1-0',
      }),
    )
    expect(sendMock.mock.calls[0]?.[0]?.text).toContain('INR 15000.00')
    expect(prismaMock.reminder.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'SENT',
          providerMessageId: 're_msg_123',
          deliveryStatus: 'SENT',
        }),
      }),
    )
  })

  it('prevents duplicate delivery when another concurrent worker claims the reminder', async () => {
    prismaMock.reminder.findMany.mockResolvedValueOnce([makeCandidate()])
    prismaMock.reminder.updateMany.mockResolvedValueOnce({ count: 0 })

    const sendMock = vi.fn()
    const summary = await processDueReminders({ emailProvider: { send: sendMock } })

    expect(summary.claimedSkipped).toBe(1)
    expect(summary.sent).toBe(0)
    expect(sendMock).not.toHaveBeenCalled()
  })

  it('skips and cancels reminders for PAID, CANCELLED, and DISPUTED invoices', async () => {
    for (const status of ['PAID', 'CANCELLED', 'DISPUTED']) {
      vi.clearAllMocks()
      prismaMock.activity.create.mockResolvedValue({ id: 'act-1' })
      const candidate = makeCandidate()
      candidate.invoice.status = status
      prismaMock.reminder.findMany.mockResolvedValueOnce([candidate])
      prismaMock.reminder.updateMany.mockResolvedValueOnce({ count: 1 })
      prismaMock.reminder.update.mockResolvedValueOnce({ id: 'rem-1', status: 'CANCELLED' })

      const sendMock = vi.fn()
      const summary = await processDueReminders({ emailProvider: { send: sendMock } })
      expect(summary.skipped).toBe(1)
      expect(sendMock).not.toHaveBeenCalled()
    }
  })

  it('retries transient provider errors with exponential backoff and marks FAILED at maxRetries', async () => {
    expect(computeBackoffMs(1, 60_000)).toBe(60_000)
    expect(computeBackoffMs(2, 60_000)).toBe(120_000)

    const now = new Date('2026-12-13T00:00:00.000Z')
    prismaMock.reminder.findMany.mockResolvedValueOnce([makeCandidate({ retryCount: 0 })])
    prismaMock.reminder.updateMany.mockResolvedValueOnce({ count: 1 })
    prismaMock.reminder.findFirst.mockResolvedValueOnce(null)
    prismaMock.reminder.update.mockResolvedValueOnce({ id: 'rem-1' })

    const failingProvider = {
      send: vi.fn().mockRejectedValue(new Error('Provider timeout')),
    }
    const retryRun = await processDueReminders({
      now,
      maxRetries: 2,
      baseBackoffMs: 60_000,
      emailProvider: failingProvider,
    })
    expect(retryRun.retrying).toBe(1)
    expect(prismaMock.reminder.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'SCHEDULED',
          deliveryStatus: 'RETRYING',
          retryCount: 1,
          nextRetryAt: new Date(now.getTime() + 60_000),
        }),
      }),
    )

    // Second failure exhausts maxRetries -> FAILED
    vi.clearAllMocks()
    prismaMock.activity.create.mockResolvedValue({ id: 'act-1' })
    prismaMock.reminder.findMany.mockResolvedValueOnce([makeCandidate({ retryCount: 1 })])
    prismaMock.reminder.updateMany.mockResolvedValueOnce({ count: 1 })
    prismaMock.reminder.findFirst.mockResolvedValueOnce(null)
    prismaMock.reminder.update.mockResolvedValueOnce({ id: 'rem-1', status: 'FAILED' })

    const failedRun = await processDueReminders({
      now,
      maxRetries: 2,
      emailProvider: failingProvider,
    })
    expect(failedRun.failed).toBe(1)
    expect(prismaMock.reminder.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'FAILED',
          deliveryStatus: 'FAILED',
          retryCount: 2,
        }),
      }),
    )
  })

  it('approves reminders explicitly and rejects resuming unapproved reminders', async () => {
    prismaMock.reminder.findFirst.mockResolvedValueOnce({
      ...makeCandidate({ status: 'PENDING_APPROVAL', approvedAt: null }),
    })
    prismaMock.reminder.update.mockResolvedValueOnce({
      ...makeCandidate({ status: 'SCHEDULED' }),
      createdAt: new Date(),
      updatedAt: new Date(),
    })

    const approved = await approveReminder('biz-1', 'rem-1', true)
    expect(approved.status).toBe('SCHEDULED')

    prismaMock.reminder.findFirst.mockResolvedValueOnce(
      makeCandidate({ status: 'PAUSED', approvedAt: null }),
    )
    await expect(resumeReminder('biz-1', 'rem-1')).rejects.toMatchObject({
      statusCode: 409,
      code: 'REMINDER_NOT_APPROVED',
    } satisfies Partial<AppError>)
  })
})
