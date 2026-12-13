import type { ReminderStatus } from '@prisma/client'
import { AppError } from './errors.js'

const TRANSITIONS: Record<ReminderStatus, readonly ReminderStatus[]> = {
  DRAFT: ['PENDING_APPROVAL', 'APPROVED', 'CANCELLED'],
  PENDING_APPROVAL: ['APPROVED', 'DRAFT', 'CANCELLED'],
  APPROVED: ['SCHEDULED', 'PAUSED', 'CANCELLED'],
  SCHEDULED: ['PAUSED', 'PENDING_APPROVAL', 'CANCELLED'],
  PAUSED: ['SCHEDULED', 'PENDING_APPROVAL', 'CANCELLED'],
  FAILED: ['SCHEDULED', 'PAUSED', 'CANCELLED'],
  SENT: [],
  CANCELLED: [],
}

const EDITABLE: readonly ReminderStatus[] = [
  'DRAFT',
  'PENDING_APPROVAL',
  'APPROVED',
  'SCHEDULED',
  'PAUSED',
  'FAILED',
]

export function canEditReminder(status: ReminderStatus): boolean {
  return EDITABLE.includes(status)
}

export function assertReminderTransition(
  from: ReminderStatus,
  to: ReminderStatus,
  requiresApproval: boolean,
): void {
  if (from === to) {
    return
  }

  if (to === 'SENT' || to === 'FAILED') {
    throw new AppError(
      409,
      'Sent and failed states are recorded by the reminder worker.',
      'INVALID_STATUS_TRANSITION',
    )
  }

  if (from === 'DRAFT' && to === 'SCHEDULED' && !requiresApproval) {
    return
  }

  if (!TRANSITIONS[from].includes(to)) {
    throw new AppError(
      409,
      `Cannot change a reminder from ${from} to ${to}.`,
      'INVALID_STATUS_TRANSITION',
    )
  }
}
