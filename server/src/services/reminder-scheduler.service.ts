import { Prisma } from '@prisma/client'
import { env } from '../config/env.js'
import { prisma } from '../config/prisma.js'
import { dateOnlyToString } from '../lib/dates.js'
import { decimalToString } from '../lib/money.js'
import { recordActivity } from './activity-log.service.js'
import { resendEmailProvider, type EmailProvider } from './email.service.js'
import { renderReminderEmail } from './reminder-template.service.js'

const LOCK_TIMEOUT_MS = 5 * 60_000
const BASE_BACKOFF_MS = 60_000
const INELIGIBLE_INVOICE_STATUSES = ['PAID', 'CANCELLED', 'DISPUTED', 'DRAFT'] as const

export type SchedulerRunSummary = {
  scanned: number
  sent: number
  retrying: number
  failed: number
  skipped: number
  claimedSkipped: number
}

export type SchedulerOptions = {
  now?: Date
  batchSize?: number
  maxRetries?: number
  baseBackoffMs?: number
  emailProvider?: EmailProvider
}

export function computeBackoffMs(retryCount: number, baseBackoffMs = BASE_BACKOFF_MS): number {
  return baseBackoffMs * Math.pow(2, Math.max(0, retryCount - 1))
}

function formatDueDateInTimezone(dueDate: Date, timezone: string): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      timeZone: timezone,
    }).format(dueDate)
  } catch {
    return dateOnlyToString(dueDate)
  }
}

export async function processDueReminders(
  options: SchedulerOptions = {},
): Promise<SchedulerRunSummary> {
  const now = options.now ?? new Date()
  const batchSize = options.batchSize ?? 25
  const maxRetries = options.maxRetries ?? env.reminderMaxRetries
  const baseBackoffMs = options.baseBackoffMs ?? BASE_BACKOFF_MS
  const emailProvider = options.emailProvider ?? resendEmailProvider
  const staleLock = new Date(now.getTime() - LOCK_TIMEOUT_MS)

  const candidates = await prisma.reminder.findMany({
    where: {
      status: 'SCHEDULED',
      sentAt: null,
      approvedAt: { not: null },
      sequence: { isActive: true },
      AND: [
        {
          OR: [
            { nextRetryAt: null, scheduledAt: { lte: now } },
            { nextRetryAt: { lte: now } },
          ],
        },
        {
          OR: [
            { processingStartedAt: null },
            { processingStartedAt: { lt: staleLock } },
          ],
        },
      ],
    },
    orderBy: { scheduledAt: 'asc' },
    take: batchSize,
    include: {
      sequence: { select: { id: true, isActive: true } },
      invoice: {
        select: {
          id: true,
          businessId: true,
          invoiceNumber: true,
          status: true,
          amount: true,
          amountPaid: true,
          currency: true,
          dueDate: true,
          publicToken: true,
          paymentUrl: true,
          customer: { select: { name: true, email: true } },
          business: {
            select: {
              businessName: true,
              email: true,
              phone: true,
              timezone: true,
            },
          },
        },
      },
    },
  })

  const summary: SchedulerRunSummary = {
    scanned: candidates.length,
    sent: 0,
    retrying: 0,
    failed: 0,
    skipped: 0,
    claimedSkipped: 0,
  }

  for (const candidate of candidates) {
    const claimed = await prisma.reminder.updateMany({
      where: {
        id: candidate.id,
        status: 'SCHEDULED',
        sentAt: null,
        approvedAt: { not: null },
        OR: [
          { processingStartedAt: null },
          { processingStartedAt: { lt: staleLock } },
        ],
      },
      data: { processingStartedAt: now },
    })

    if (claimed.count !== 1) {
      summary.claimedSkipped += 1
      continue
    }

    const inv = candidate.invoice
    const remaining = inv.amount.minus(inv.amountPaid)

    // Eligibility checks
    let skipReason: string | null = null
    if ((INELIGIBLE_INVOICE_STATUSES as readonly string[]).includes(inv.status)) {
      skipReason = `Invoice status is ${inv.status}.`
    } else if (remaining.lte(0)) {
      skipReason = 'Outstanding balance is zero.'
    } else if (!inv.customer.email) {
      skipReason = 'Customer has no email address.'
    }

    if (skipReason) {
      await prisma.$transaction(async (tx) => {
        await tx.reminder.update({
          where: { id: candidate.id },
          data: {
            status: 'CANCELLED',
            deliveryStatus: 'SKIPPED',
            failureReason: skipReason,
            processingStartedAt: null,
          },
        })
        await recordActivity(tx, {
          businessId: inv.businessId,
          invoiceId: inv.id,
          activityType: 'REMINDER_SKIPPED',
          description: `Reminder stage ${candidate.stage} for ${inv.invoiceNumber} skipped: ${skipReason}`,
          metadata: { reminderId: candidate.id, reason: skipReason },
        })
      })
      summary.skipped += 1
      continue
    }

    // Check if another reminder for the same invoice & stage was already sent
    const alreadySentSameStage = await prisma.reminder.findFirst({
      where: {
        invoiceId: inv.id,
        stage: candidate.stage,
        status: 'SENT',
        NOT: { id: candidate.id },
      },
      select: { id: true },
    })
    if (alreadySentSameStage) {
      await prisma.reminder.update({
        where: { id: candidate.id },
        data: {
          status: 'CANCELLED',
          deliveryStatus: 'SKIPPED',
          failureReason: 'A reminder for this stage was already sent.',
          processingStartedAt: null,
        },
      })
      summary.skipped += 1
      continue
    }

    const rendered = renderReminderEmail({
      stage: candidate.stage,
      businessName: inv.business.businessName,
      businessEmail: inv.business.email,
      businessPhone: inv.business.phone,
      businessTimezone: inv.business.timezone,
      customerName: inv.customer.name,
      invoiceNumber: inv.invoiceNumber,
      amount: decimalToString(inv.amount),
      outstandingBalance: decimalToString(Prisma.Decimal.max(new Prisma.Decimal(0), remaining)),
      currency: inv.currency,
      dueDate: formatDueDateInTimezone(inv.dueDate, inv.business.timezone),
      customSubject: candidate.subject,
      customMessage: candidate.message,
      publicToken: inv.publicToken,
      paymentUrl: inv.paymentUrl,
    })

    try {
      const result = await emailProvider.send({
        to: inv.customer.email!,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        replyTo: inv.business.email,
        idempotencyKey: `dueflow-reminder-${candidate.id}-${candidate.retryCount}`,
      })

      await prisma.$transaction(async (tx) => {
        await tx.reminder.update({
          where: { id: candidate.id },
          data: {
            status: 'SENT',
            sentAt: now,
            lastAttemptAt: now,
            providerMessageId: result.providerMessageId,
            deliveryStatus: 'SENT',
            failureReason: null,
            nextRetryAt: null,
            processingStartedAt: null,
          },
        })
        await recordActivity(tx, {
          businessId: inv.businessId,
          invoiceId: inv.id,
          activityType: 'REMINDER_SENT',
          description: `Reminder stage ${candidate.stage} sent for ${inv.invoiceNumber}.`,
          metadata: {
            reminderId: candidate.id,
            providerMessageId: result.providerMessageId,
          },
        })
      })
      summary.sent += 1
    } catch (error) {
      const failureMessage =
        error instanceof Error ? error.message.slice(0, 500) : 'Email delivery failed.'
      const nextRetryCount = candidate.retryCount + 1
      const exhausted = nextRetryCount >= maxRetries

      if (exhausted) {
        await prisma.$transaction(async (tx) => {
          await tx.reminder.update({
            where: { id: candidate.id },
            data: {
              status: 'FAILED',
              deliveryStatus: 'FAILED',
              retryCount: nextRetryCount,
              lastAttemptAt: now,
              nextRetryAt: null,
              failureReason: failureMessage,
              processingStartedAt: null,
            },
          })
          await recordActivity(tx, {
            businessId: inv.businessId,
            invoiceId: inv.id,
            activityType: 'REMINDER_FAILED',
            description: `Reminder stage ${candidate.stage} failed for ${inv.invoiceNumber}: ${failureMessage}`,
            metadata: { reminderId: candidate.id, retryCount: nextRetryCount },
          })
        })
        summary.failed += 1
      } else {
        const nextRetryAt = new Date(now.getTime() + computeBackoffMs(nextRetryCount, baseBackoffMs))
        await prisma.reminder.update({
          where: { id: candidate.id },
          data: {
            status: 'SCHEDULED',
            deliveryStatus: 'RETRYING',
            retryCount: nextRetryCount,
            lastAttemptAt: now,
            nextRetryAt,
            failureReason: failureMessage,
            processingStartedAt: null,
          },
        })
        summary.retrying += 1
      }
    }
  }

  return summary
}
