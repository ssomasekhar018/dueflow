import { Prisma } from '@prisma/client'
import { prisma } from '../config/prisma.js'
import { dateOnlyToString } from '../lib/dates.js'
import { AppError } from '../lib/errors.js'
import { decimalToString } from '../lib/money.js'
import { pageSkip, toPagination } from '../lib/pagination.js'
import { isUniqueViolation } from '../lib/prisma-errors.js'
import { assertReminderTransition, canEditReminder } from '../lib/reminder-rules.js'
import type { ListResult } from '../types/api.js'
import type {
  CreateReminderInput,
  ListReminderQuery,
  UpdateReminderInput,
} from '../validators/reminder.js'
import { recordActivity } from './activity-log.service.js'
import { renderReminderEmail, type RenderedReminderEmail } from './reminder-template.service.js'

const reminderInclude = {
  sequence: {
    select: { id: true, isActive: true, requiresApproval: true },
  },
  invoice: {
    select: {
      id: true,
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
} satisfies Prisma.ReminderInclude

type ReminderWithRelations = Prisma.ReminderGetPayload<{ include: typeof reminderInclude }>

export type ReminderResponse = {
  id: string
  sequenceId: string
  invoiceId: string
  invoiceNumber: string
  stage: number
  subject: string
  message: string
  scheduledAt: string
  approvedAt: string | null
  pausedAt: string | null
  sentAt: string | null
  providerMessageId: string | null
  deliveryStatus: string | null
  retryCount: number
  nextRetryAt: string | null
  lastAttemptAt: string | null
  failureReason: string | null
  status: ReminderWithRelations['status']
  timezone: string
  sequence: {
    id: string
    isActive: boolean
    requiresApproval: boolean
  }
  createdAt: string
  updatedAt: string
}

function serializeReminder(reminder: ReminderWithRelations): ReminderResponse {
  return {
    id: reminder.id,
    sequenceId: reminder.sequenceId,
    invoiceId: reminder.invoiceId,
    invoiceNumber: reminder.invoice.invoiceNumber,
    stage: reminder.stage,
    subject: reminder.subject,
    message: reminder.message,
    scheduledAt: reminder.scheduledAt.toISOString(),
    approvedAt: reminder.approvedAt?.toISOString() ?? null,
    pausedAt: reminder.pausedAt?.toISOString() ?? null,
    sentAt: reminder.sentAt?.toISOString() ?? null,
    providerMessageId: reminder.providerMessageId,
    deliveryStatus: reminder.deliveryStatus,
    retryCount: reminder.retryCount,
    nextRetryAt: reminder.nextRetryAt?.toISOString() ?? null,
    lastAttemptAt: reminder.lastAttemptAt?.toISOString() ?? null,
    failureReason: reminder.failureReason,
    status: reminder.status,
    timezone: reminder.invoice.business.timezone,
    sequence: reminder.sequence,
    createdAt: reminder.createdAt.toISOString(),
    updatedAt: reminder.updatedAt.toISOString(),
  }
}

async function assertScheduleAvailable(
  tx: Prisma.TransactionClient,
  invoiceId: string,
  scheduledAt: Date,
  reminderId?: string,
): Promise<void> {
  const duplicate = await tx.reminder.findFirst({
    where: {
      invoiceId,
      scheduledAt,
      status: { notIn: ['CANCELLED', 'FAILED'] },
      ...(reminderId ? { NOT: { id: reminderId } } : {}),
    },
  })
  if (duplicate) {
    throw new AppError(409, 'A reminder is already scheduled at this time.', 'DUPLICATE_REMINDER')
  }
}

export async function createReminder(
  businessId: string,
  input: CreateReminderInput,
): Promise<ReminderResponse> {
  try {
    const reminder = await prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findFirst({
        where: { id: input.invoiceId, businessId },
      })
      if (!invoice) {
        throw new AppError(404, 'Invoice not found', 'INVOICE_NOT_FOUND')
      }
      if (invoice.status === 'PAID' || invoice.status === 'CANCELLED') {
        throw new AppError(
          409,
          'Reminders cannot be added to a paid or cancelled invoice.',
          'INVOICE_NOT_REMINDABLE',
        )
      }

      let sequence = await tx.reminderSequence.findUnique({ where: { invoiceId: invoice.id } })
      if (!sequence) {
        sequence = await tx.reminderSequence.create({
          data: { invoiceId: invoice.id, isActive: false, requiresApproval: true },
        })
      }

      assertReminderTransition('DRAFT', input.status, sequence.requiresApproval)
      await assertScheduleAvailable(tx, invoice.id, input.scheduledAt)

      const approvedAt =
        input.status === 'APPROVED' || input.status === 'SCHEDULED' ? new Date() : null

      const created = await tx.reminder.create({
        data: {
          sequenceId: sequence.id,
          invoiceId: invoice.id,
          stage: input.stage,
          subject: input.subject,
          message: input.message,
          scheduledAt: input.scheduledAt,
          approvedAt,
          status: input.status,
        },
        include: reminderInclude,
      })

      if (input.status === 'SCHEDULED') {
        await tx.reminderSequence.update({
          where: { id: sequence.id },
          data: { isActive: true },
        })
        created.sequence = { ...created.sequence, isActive: true }
      }

      await recordActivity(tx, {
        businessId,
        invoiceId: invoice.id,
        activityType: 'REMINDER_CREATED',
        description: `Reminder stage ${created.stage} created for ${invoice.invoiceNumber}.`,
        metadata: { reminderId: created.id, stage: created.stage, status: created.status },
      })

      return created
    })

    return serializeReminder(reminder)
  } catch (error) {
    if (isUniqueViolation(error, 'stage')) {
      throw new AppError(409, 'This reminder stage already exists for the invoice.', 'REMINDER_STAGE_EXISTS')
    }
    throw error
  }
}

export async function listReminders(
  businessId: string,
  query: ListReminderQuery,
): Promise<ListResult<ReminderResponse>> {
  const where: Prisma.ReminderWhereInput = {
    invoice: { businessId },
    ...(query.invoiceId ? { invoiceId: query.invoiceId } : {}),
    ...(query.status ? { status: query.status } : {}),
  }

  const [total, reminders] = await Promise.all([
    prisma.reminder.count({ where }),
    prisma.reminder.findMany({
      where,
      include: reminderInclude,
      orderBy: { scheduledAt: 'asc' },
      skip: pageSkip(query.page, query.limit),
      take: query.limit,
    }),
  ])

  return {
    items: reminders.map(serializeReminder),
    pagination: toPagination(query.page, query.limit, total),
  }
}

export async function previewReminder(
  businessId: string,
  id: string,
): Promise<RenderedReminderEmail> {
  const reminder = await prisma.reminder.findFirst({
    where: { id, invoice: { businessId } },
    include: reminderInclude,
  })
  if (!reminder) {
    throw new AppError(404, 'Reminder not found.', 'REMINDER_NOT_FOUND')
  }

  const inv = reminder.invoice
  const remaining = Prisma.Decimal.max(new Prisma.Decimal(0), inv.amount.minus(inv.amountPaid))

  return renderReminderEmail({
    stage: reminder.stage,
    businessName: inv.business.businessName,
    businessEmail: inv.business.email,
    businessPhone: inv.business.phone,
    businessTimezone: inv.business.timezone,
    customerName: inv.customer.name,
    invoiceNumber: inv.invoiceNumber,
    amount: decimalToString(inv.amount),
    outstandingBalance: decimalToString(remaining),
    currency: inv.currency,
    dueDate: dateOnlyToString(inv.dueDate),
    customSubject: reminder.subject,
    customMessage: reminder.message,
    publicToken: inv.publicToken,
    paymentUrl: inv.paymentUrl,
  })
}

export async function updateReminder(
  businessId: string,
  id: string,
  input: UpdateReminderInput,
): Promise<ReminderResponse> {
  try {
    const reminder = await prisma.$transaction(async (tx) => {
      const existing = await tx.reminder.findFirst({
        where: { id, invoice: { businessId } },
        include: reminderInclude,
      })
      if (!existing) {
        throw new AppError(404, 'Reminder not found.', 'REMINDER_NOT_FOUND')
      }
      if (!canEditReminder(existing.status)) {
        throw new AppError(409, 'Sent or cancelled reminders cannot be edited.', 'REMINDER_LOCKED')
      }

      const nextStatus = input.status ?? existing.status
      assertReminderTransition(existing.status, nextStatus, existing.sequence.requiresApproval)

      if (input.stage !== undefined && input.stage !== existing.stage) {
        const stageClash = await tx.reminder.findFirst({
          where: { sequenceId: existing.sequenceId, stage: input.stage, NOT: { id: existing.id } },
        })
        if (stageClash) {
          throw new AppError(409, 'This reminder stage already exists for the invoice.', 'REMINDER_STAGE_EXISTS')
        }
      }

      const scheduledAt = input.scheduledAt ?? existing.scheduledAt
      if (input.scheduledAt && input.scheduledAt.getTime() !== existing.scheduledAt.getTime()) {
        await assertScheduleAvailable(tx, existing.invoiceId, scheduledAt, existing.id)
      }

      const approvedAt =
        existing.approvedAt ??
        (nextStatus === 'APPROVED' || nextStatus === 'SCHEDULED' ? new Date() : null)

      const updated = await tx.reminder.update({
        where: { id: existing.id },
        data: {
          stage: input.stage,
          subject: input.subject,
          message: input.message,
          scheduledAt: input.scheduledAt,
          status: nextStatus,
          approvedAt,
        },
        include: reminderInclude,
      })

      if (existing.status !== 'SCHEDULED' && nextStatus === 'SCHEDULED') {
        await tx.reminderSequence.update({
          where: { id: existing.sequenceId },
          data: { isActive: true },
        })
        updated.sequence = { ...updated.sequence, isActive: true }
      }

      await recordActivity(tx, {
        businessId,
        invoiceId: existing.invoiceId,
        activityType: 'REMINDER_EDITED',
        description: `Reminder stage ${updated.stage} for ${existing.invoice.invoiceNumber} edited.`,
        metadata: { reminderId: updated.id, status: updated.status },
      })

      return updated
    })

    return serializeReminder(reminder)
  } catch (error) {
    if (isUniqueViolation(error, 'stage')) {
      throw new AppError(409, 'This reminder stage already exists for the invoice.', 'REMINDER_STAGE_EXISTS')
    }
    throw error
  }
}

export async function approveReminder(
  businessId: string,
  id: string,
  scheduleImmediately = true,
): Promise<ReminderResponse> {
  const reminder = await prisma.$transaction(async (tx) => {
    const existing = await tx.reminder.findFirst({
      where: { id, invoice: { businessId } },
      include: reminderInclude,
    })
    if (!existing) {
      throw new AppError(404, 'Reminder not found.', 'REMINDER_NOT_FOUND')
    }
    if (existing.status === 'SENT' || existing.status === 'CANCELLED') {
      throw new AppError(409, 'Sent or cancelled reminders cannot be approved.', 'REMINDER_LOCKED')
    }
    if (existing.invoice.status === 'PAID' || existing.invoice.status === 'CANCELLED') {
      throw new AppError(
        409,
        'Reminders for paid or cancelled invoices cannot be approved.',
        'INVOICE_NOT_REMINDABLE',
      )
    }

    const nextStatus = scheduleImmediately ? 'SCHEDULED' : 'APPROVED'
    const now = new Date()

    const updated = await tx.reminder.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        approvedAt: existing.approvedAt ?? now,
        pausedAt: null,
        failureReason: null,
      },
      include: reminderInclude,
    })

    if (scheduleImmediately) {
      await tx.reminderSequence.update({
        where: { id: existing.sequenceId },
        data: { isActive: true },
      })
      updated.sequence = { ...updated.sequence, isActive: true }
    }

    await recordActivity(tx, {
      businessId,
      invoiceId: existing.invoiceId,
      activityType: 'REMINDER_APPROVED',
      description: `Reminder stage ${updated.stage} for ${existing.invoice.invoiceNumber} approved (${nextStatus}).`,
      metadata: { reminderId: updated.id, status: nextStatus },
    })

    return updated
  })

  return serializeReminder(reminder)
}

export async function pauseReminder(businessId: string, id: string): Promise<ReminderResponse> {
  const reminder = await prisma.$transaction(async (tx) => {
    const existing = await tx.reminder.findFirst({
      where: { id, invoice: { businessId } },
      include: reminderInclude,
    })
    if (!existing) {
      throw new AppError(404, 'Reminder not found.', 'REMINDER_NOT_FOUND')
    }
    if (existing.status === 'SENT' || existing.status === 'CANCELLED') {
      throw new AppError(409, 'Sent or cancelled reminders cannot be paused.', 'REMINDER_LOCKED')
    }

    const updated = await tx.reminder.update({
      where: { id: existing.id },
      data: {
        status: existing.status === 'SCHEDULED' || existing.status === 'APPROVED' ? 'PAUSED' : existing.status,
        pausedAt: new Date(),
      },
      include: reminderInclude,
    })

    await tx.reminderSequence.update({
      where: { id: existing.sequenceId },
      data: { isActive: false },
    })
    updated.sequence = { ...updated.sequence, isActive: false }

    await recordActivity(tx, {
      businessId,
      invoiceId: existing.invoiceId,
      activityType: 'REMINDER_PAUSED',
      description: `Reminder stage ${existing.stage} paused for ${existing.invoice.invoiceNumber}.`,
      metadata: { reminderId: existing.id, sequenceId: existing.sequenceId },
    })

    return updated
  })

  return serializeReminder(reminder)
}

export async function resumeReminder(businessId: string, id: string): Promise<ReminderResponse> {
  const reminder = await prisma.$transaction(async (tx) => {
    const existing = await tx.reminder.findFirst({
      where: { id, invoice: { businessId } },
      include: reminderInclude,
    })
    if (!existing) {
      throw new AppError(404, 'Reminder not found.', 'REMINDER_NOT_FOUND')
    }
    if (existing.status === 'SENT' || existing.status === 'CANCELLED') {
      throw new AppError(409, 'Sent or cancelled reminders cannot be resumed.', 'REMINDER_LOCKED')
    }
    if (!existing.approvedAt) {
      throw new AppError(
        409,
        'Reminder must be approved before it can be scheduled.',
        'REMINDER_NOT_APPROVED',
      )
    }

    const updated = await tx.reminder.update({
      where: { id: existing.id },
      data: {
        status: 'SCHEDULED',
        pausedAt: null,
      },
      include: reminderInclude,
    })

    await tx.reminderSequence.update({
      where: { id: existing.sequenceId },
      data: { isActive: true },
    })
    updated.sequence = { ...updated.sequence, isActive: true }

    await recordActivity(tx, {
      businessId,
      invoiceId: existing.invoiceId,
      activityType: 'REMINDER_RESUMED',
      description: `Reminder stage ${existing.stage} resumed for ${existing.invoice.invoiceNumber}.`,
      metadata: { reminderId: existing.id },
    })

    return updated
  })

  return serializeReminder(reminder)
}

export async function cancelReminder(businessId: string, id: string): Promise<ReminderResponse> {
  const reminder = await prisma.$transaction(async (tx) => {
    const existing = await tx.reminder.findFirst({
      where: { id, invoice: { businessId } },
      include: reminderInclude,
    })
    if (!existing) {
      throw new AppError(404, 'Reminder not found.', 'REMINDER_NOT_FOUND')
    }
    if (existing.status === 'SENT') {
      throw new AppError(409, 'Sent reminders cannot be cancelled.', 'REMINDER_LOCKED')
    }

    const updated = await tx.reminder.update({
      where: { id: existing.id },
      data: { status: 'CANCELLED' },
      include: reminderInclude,
    })

    await recordActivity(tx, {
      businessId,
      invoiceId: existing.invoiceId,
      activityType: 'REMINDER_CANCELLED',
      description: `Reminder stage ${existing.stage} cancelled for ${existing.invoice.invoiceNumber}.`,
      metadata: { reminderId: existing.id },
    })

    return updated
  })

  return serializeReminder(reminder)
}
