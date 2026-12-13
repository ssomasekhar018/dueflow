import { Prisma } from '@prisma/client'
import { prisma } from '../config/prisma.js'
import { dateOnlyToString, dateOnlyToUtc, startOfUtcDay } from '../lib/dates.js'
import { AppError } from '../lib/errors.js'
import { assertManualStatusTransition, isOverdueInvoice } from '../lib/invoice-rules.js'
import { decimalToString } from '../lib/money.js'
import { isPublicToken } from '../lib/tokens.js'
import { recordActivity } from './activity-log.service.js'
import type { CreateDisputeInput, CreatePaymentPromiseInput } from '../validators/public.js'

export type PublicInvoiceResponse = {
  invoiceNumber: string
  description: string | null
  amount: string
  amountPaid: string
  remaining: string
  currency: string
  issueDate: string
  dueDate: string
  status: string
  isOverdue: boolean
  paymentUrl: string | null
  business: {
    businessName: string
    email: string
    phone: string | null
    address: string | null
    logoUrl: string | null
  }
  customer: {
    name: string
    companyName: string | null
  }
  paymentPromises: {
    promisedDate: string
    customerNote: string | null
    status: string
    createdAt: string
  }[]
  disputes: {
    reason: string
    description: string
    status: string
    createdAt: string
  }[]
}

export type PublicPaymentPromiseResponse = {
  promisedDate: string
  customerNote: string | null
  status: string
  createdAt: string
}

export type PublicDisputeResponse = {
  reason: string
  description: string
  status: string
  createdAt: string
}

function sanitizePaymentUrl(url: string | null): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString()
    }
    return null
  } catch {
    return null
  }
}

function assertValidToken(token: string): void {
  if (!isPublicToken(token)) {
    throw new AppError(404, 'Invoice not found.', 'INVOICE_NOT_FOUND')
  }
}

function assertCustomerActionAllowed(status: string): void {
  if (status === 'PAID') {
    throw new AppError(409, 'This invoice has already been paid.', 'INVOICE_ALREADY_PAID')
  }
  if (status === 'CANCELLED') {
    throw new AppError(409, 'This invoice has been cancelled.', 'INVOICE_CANCELLED')
  }
  if (status === 'DRAFT') {
    throw new AppError(409, 'This invoice is not active yet.', 'INVOICE_NOT_ACTIVE')
  }
}

export async function getPublicInvoice(token: string): Promise<PublicInvoiceResponse> {
  assertValidToken(token)

  const invoice = await prisma.invoice.findUnique({
    where: { publicToken: token },
    select: {
      invoiceNumber: true,
      description: true,
      amount: true,
      amountPaid: true,
      currency: true,
      issueDate: true,
      dueDate: true,
      status: true,
      paymentUrl: true,
      business: {
        select: {
          businessName: true,
          email: true,
          phone: true,
          address: true,
          logoUrl: true,
        },
      },
      customer: {
        select: {
          name: true,
          companyName: true,
        },
      },
      paymentPromises: {
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          promisedDate: true,
          customerNote: true,
          status: true,
          createdAt: true,
        },
      },
      disputes: {
        orderBy: { createdAt: 'desc' },
        take: 5,
        select: {
          reason: true,
          description: true,
          status: true,
          createdAt: true,
        },
      },
    },
  })

  if (!invoice) {
    throw new AppError(404, 'Invoice not found.', 'INVOICE_NOT_FOUND')
  }

  const now = new Date()
  const remaining = Prisma.Decimal.max(
    new Prisma.Decimal(0),
    invoice.amount.minus(invoice.amountPaid),
  )

  return {
    invoiceNumber: invoice.invoiceNumber,
    description: invoice.description,
    amount: decimalToString(invoice.amount),
    amountPaid: decimalToString(invoice.amountPaid),
    remaining: decimalToString(remaining),
    currency: invoice.currency,
    issueDate: dateOnlyToString(invoice.issueDate),
    dueDate: dateOnlyToString(invoice.dueDate),
    status: invoice.status,
    isOverdue: isOverdueInvoice(invoice.status, invoice.dueDate, now),
    paymentUrl: sanitizePaymentUrl(invoice.paymentUrl),
    business: invoice.business,
    customer: invoice.customer,
    paymentPromises: invoice.paymentPromises.map((p) => ({
      promisedDate: dateOnlyToString(p.promisedDate),
      customerNote: p.customerNote,
      status: p.status,
      createdAt: p.createdAt.toISOString(),
    })),
    disputes: invoice.disputes.map((d) => ({
      reason: d.reason,
      description: d.description,
      status: d.status,
      createdAt: d.createdAt.toISOString(),
    })),
  }
}

export async function submitPaymentPromise(
  token: string,
  input: CreatePaymentPromiseInput,
): Promise<PublicPaymentPromiseResponse> {
  assertValidToken(token)

  const promisedUtc = dateOnlyToUtc(input.promisedDate)
  const todayUtc = startOfUtcDay(new Date())
  if (promisedUtc.getTime() < todayUtc.getTime()) {
    throw new AppError(
      400,
      'Promised payment date must be today or in the future.',
      'INVALID_PROMISE_DATE',
    )
  }

  return prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findUnique({
      where: { publicToken: token },
      select: {
        id: true,
        businessId: true,
        invoiceNumber: true,
        status: true,
      },
    })

    if (!invoice) {
      throw new AppError(404, 'Invoice not found.', 'INVOICE_NOT_FOUND')
    }

    assertCustomerActionAllowed(invoice.status)
    if (invoice.status === 'DISPUTED') {
      throw new AppError(
        409,
        'Payment promises cannot be submitted while an invoice is disputed.',
        'INVOICE_DISPUTED',
      )
    }

    const promise = await tx.paymentPromise.create({
      data: {
        invoiceId: invoice.id,
        promisedDate: promisedUtc,
        customerNote: input.customerNote?.trim() || null,
        status: 'OPEN',
      },
      select: {
        promisedDate: true,
        customerNote: true,
        status: true,
        createdAt: true,
      },
    })

    await recordActivity(tx, {
      businessId: invoice.businessId,
      invoiceId: invoice.id,
      activityType: 'PAYMENT_PROMISED',
      description: `Customer promised payment for ${invoice.invoiceNumber} on ${input.promisedDate}.`,
      metadata: {
        promisedDate: input.promisedDate,
        customerNote: promise.customerNote,
      },
    })

    return {
      promisedDate: dateOnlyToString(promise.promisedDate),
      customerNote: promise.customerNote,
      status: promise.status,
      createdAt: promise.createdAt.toISOString(),
    }
  })
}

export async function submitInvoiceDispute(
  token: string,
  input: CreateDisputeInput,
): Promise<PublicDisputeResponse> {
  assertValidToken(token)

  return prisma.$transaction(async (tx) => {
    const invoice = await tx.invoice.findUnique({
      where: { publicToken: token },
      select: {
        id: true,
        businessId: true,
        invoiceNumber: true,
        status: true,
        disputes: {
          where: { status: { in: ['OPEN', 'UNDER_REVIEW'] } },
          select: { id: true },
        },
      },
    })

    if (!invoice) {
      throw new AppError(404, 'Invoice not found.', 'INVOICE_NOT_FOUND')
    }

    assertCustomerActionAllowed(invoice.status)
    if (invoice.status === 'DISPUTED' || invoice.disputes.length > 0) {
      throw new AppError(
        409,
        'An active dispute already exists for this invoice.',
        'DISPUTE_ALREADY_OPEN',
      )
    }

    assertManualStatusTransition(invoice.status, 'DISPUTED')

    const dispute = await tx.dispute.create({
      data: {
        invoiceId: invoice.id,
        reason: input.reason,
        description: input.description?.trim() || input.reason,
        status: 'OPEN',
      },
      select: {
        reason: true,
        description: true,
        status: true,
        createdAt: true,
      },
    })

    await tx.invoice.update({
      where: { id: invoice.id },
      data: { status: 'DISPUTED' },
    })

    await recordActivity(tx, {
      businessId: invoice.businessId,
      invoiceId: invoice.id,
      activityType: 'INVOICE_DISPUTED',
      description: `Customer disputed invoice ${invoice.invoiceNumber}: ${input.reason}`,
      metadata: {
        reason: dispute.reason,
      },
    })

    return {
      reason: dispute.reason,
      description: dispute.description,
      status: dispute.status,
      createdAt: dispute.createdAt.toISOString(),
    }
  })
}
