import { dateOnlyToUtc } from '../../lib/dates.js'
import { AppError, isAppError } from '../../lib/errors.js'
import { getInvoice } from '../../services/invoice.service.js'
import { createReminder, listReminders, pauseReminder, updateReminder } from '../../services/reminder.service.js'
import type { McpBusiness } from '../auth.js'
import type { UpdateReminderSequenceInput } from '../schemas/reminder.schema.js'
import { toolResult } from '../result.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'

export function scheduledFromDueDate(dueDate: string, daysAfterDueDate: number): Date {
  const date = dateOnlyToUtc(dueDate)
  date.setUTCDate(date.getUTCDate() + daysAfterDueDate)
  date.setUTCHours(9, 0, 0, 0)
  return date
}

export async function updateReminderSequence(
  business: McpBusiness,
  input: UpdateReminderSequenceInput,
): Promise<CallToolResult> {
  if (input.isActive === true) {
    throw new AppError(
      403,
      'Claude cannot activate reminder sequences. The business owner must approve them in DueFlow.',
      'REMINDER_ACTIVATION_FORBIDDEN',
    )
  }

  const invoice = await getInvoice(business.id, input.invoiceId)
  const existing = await listReminders(business.id, {
    invoiceId: invoice.id,
    page: 1,
    limit: 100,
  })

  const updated: { id: string; stage: number; status: string; scheduledAt: string }[] = []
  const unchangedSent: number[] = []
  const errors: { stage: number; code: string; message: string }[] = []

  for (const reminder of input.reminders) {
    const match = existing.items.find((item) => item.stage === reminder.stage)
    if (match?.status === 'SENT') {
      unchangedSent.push(reminder.stage)
      errors.push({
        stage: reminder.stage,
        code: 'REMINDER_ALREADY_SENT',
        message: 'Sent reminders cannot be modified.',
      })
      continue
    }

    const scheduledAt = scheduledFromDueDate(invoice.dueDate, reminder.daysAfterDueDate)
    try {
      if (!match) {
        const created = await createReminder(business.id, {
          invoiceId: invoice.id,
          stage: reminder.stage,
          subject: reminder.subject,
          message: reminder.message,
          scheduledAt,
          status: 'DRAFT',
        })
        updated.push({
          id: created.id,
          stage: created.stage,
          status: created.status,
          scheduledAt: created.scheduledAt,
        })
        continue
      }

      if (match.status === 'CANCELLED') {
        errors.push({
          stage: reminder.stage,
          code: 'REMINDER_LOCKED',
          message: 'Cancelled reminders cannot be edited.',
        })
        continue
      }

      const saved = await updateReminder(business.id, match.id, {
        subject: reminder.subject,
        message: reminder.message,
        scheduledAt,
      })
      updated.push({
        id: saved.id,
        stage: saved.stage,
        status: saved.status,
        scheduledAt: saved.scheduledAt,
      })
    } catch (error) {
      const appError = isAppError(error)
        ? error
        : new AppError(500, 'The reminder could not be updated.', 'INTERNAL_ERROR')
      errors.push({ stage: reminder.stage, code: appError.code, message: appError.message })
    }
  }

  let sequenceActive: boolean | null = null
  if (input.isActive === false) {
    const reminderId = existing.items[0]?.id ?? updated[0]?.id
    if (reminderId) {
      const paused = await pauseReminder(business.id, reminderId)
      sequenceActive = paused.sequence.isActive
    }
  }

  return toolResult({
    success: errors.length === 0,
    message: errors.length === 0 ? 'Reminder sequence updated' : 'Some reminders could not be updated',
    data: {
      invoiceId: invoice.id,
      invoiceNumber: invoice.invoiceNumber,
      sequenceActive,
      updated,
      unchangedSent,
      errors,
    },
  })
}
