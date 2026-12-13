import { InvoiceStatus, Prisma } from '@prisma/client'
import { isPastDue, startOfUtcDay } from './dates.js'
import { AppError } from './errors.js'

const MANUAL_TRANSITIONS: Record<InvoiceStatus, readonly InvoiceStatus[]> = {
  DRAFT: ['PENDING', 'CANCELLED'],
  PENDING: ['DISPUTED', 'CANCELLED'],
  OVERDUE: ['DISPUTED', 'CANCELLED'],
  PARTIALLY_PAID: ['DISPUTED', 'CANCELLED'],
  DISPUTED: ['PENDING', 'CANCELLED'],
  PAID: [],
  CANCELLED: [],
}

export function isOverdueInvoice(status: InvoiceStatus, dueDate: Date, now: Date): boolean {
  if (status === 'PAID' || status === 'CANCELLED' || status === 'DRAFT') {
    return false
  }

  return status === 'OVERDUE' || isPastDue(dueDate, now)
}

export function reconcileInvoiceStatus(
  status: InvoiceStatus,
  dueDate: Date,
  amountPaid: Prisma.Decimal,
  now: Date,
): InvoiceStatus {
  if (status === 'PAID' || status === 'CANCELLED' || status === 'DRAFT' || status === 'DISPUTED') {
    return status
  }

  if (amountPaid.gt(0)) {
    return 'PARTIALLY_PAID'
  }

  if (isPastDue(dueDate, now)) {
    return 'OVERDUE'
  }

  return 'PENDING'
}

export function assertManualStatusTransition(from: InvoiceStatus, to: InvoiceStatus): void {
  if (to === 'PAID' || to === 'PARTIALLY_PAID') {
    throw new AppError(
      409,
      'Record a payment to change the paid amount. Status cannot be set to paid directly.',
      'STATUS_TRANSITION_REQUIRES_PAYMENT',
    )
  }

  if (to === 'OVERDUE') {
    throw new AppError(
      409,
      'Overdue is calculated from the due date.',
      'STATUS_IS_CALCULATED',
    )
  }

  if (!MANUAL_TRANSITIONS[from].includes(to)) {
    throw new AppError(
      409,
      `Cannot change an invoice from ${from} to ${to}.`,
      'INVALID_STATUS_TRANSITION',
    )
  }
}

export function applyPaymentAmount(
  invoiceAmount: Prisma.Decimal,
  amountPaid: Prisma.Decimal,
  payment: Prisma.Decimal,
): { amountPaid: Prisma.Decimal; status: 'PARTIALLY_PAID' | 'PAID' } {
  if (payment.lte(0)) {
    throw new AppError(400, 'Payment amount must be greater than zero.', 'VALIDATION_ERROR')
  }

  const remaining = invoiceAmount.minus(amountPaid)
  if (payment.gt(remaining)) {
    throw new AppError(
      409,
      'Payment exceeds the remaining invoice balance.',
      'OVERPAYMENT',
    )
  }

  const nextPaid = amountPaid.plus(payment)
  return {
    amountPaid: nextPaid,
    status: nextPaid.eq(invoiceAmount) ? 'PAID' : 'PARTIALLY_PAID',
  }
}

export function overdueListFilter(now: Date): Prisma.InvoiceWhereInput {
  const today = startOfUtcDay(now)
  return {
    OR: [
      { status: 'OVERDUE' },
      { status: 'PARTIALLY_PAID', dueDate: { lt: today } },
    ],
  }
}
