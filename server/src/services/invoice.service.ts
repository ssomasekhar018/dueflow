import type { Prisma } from '@prisma/client'
import { prisma } from '../config/prisma.js'
import { dateOnlyToString, dateOnlyToUtc, startOfUtcDay } from '../lib/dates.js'
import { AppError } from '../lib/errors.js'
import {
  assertManualStatusTransition,
  isOverdueInvoice,
  overdueListFilter,
  reconcileInvoiceStatus,
} from '../lib/invoice-rules.js'
import { decimalToString } from '../lib/money.js'
import { pageSkip, toPagination } from '../lib/pagination.js'
import { isUniqueViolation } from '../lib/prisma-errors.js'
import { createPublicToken } from '../lib/tokens.js'
import type { ListResult } from '../types/api.js'
import type {
  CreateInvoiceInput,
  ListInvoiceQuery,
  UpdateInvoiceInput,
  UpdateInvoiceStatusInput,
} from '../validators/invoice.js'
import { recordActivity } from './activity-log.service.js'

const invoiceInclude = {
  customer: {
    select: {
      id: true,
      name: true,
      email: true,
      companyName: true,
    },
  },
} satisfies Prisma.InvoiceInclude

type InvoiceWithCustomer = Prisma.InvoiceGetPayload<{ include: typeof invoiceInclude }>

export type InvoiceResponse = {
  id: string
  businessId: string
  customerId: string
  invoiceNumber: string
  description: string | null
  amount: string
  amountPaid: string
  currency: string
  issueDate: string
  dueDate: string
  paymentUrl: string | null
  publicToken: string | null
  status: InvoiceWithCustomer['status']
  isOverdue: boolean
  createdAt: string
  updatedAt: string
  customer: {
    id: string
    name: string
    email: string | null
    companyName: string | null
  }
}

function serializeInvoice(invoice: InvoiceWithCustomer, now = new Date()): InvoiceResponse {
  return {
    id: invoice.id,
    businessId: invoice.businessId,
    customerId: invoice.customerId,
    invoiceNumber: invoice.invoiceNumber,
    description: invoice.description,
    amount: decimalToString(invoice.amount),
    amountPaid: decimalToString(invoice.amountPaid),
    currency: invoice.currency,
    issueDate: dateOnlyToString(invoice.issueDate),
    dueDate: dateOnlyToString(invoice.dueDate),
    paymentUrl: invoice.paymentUrl,
    publicToken: invoice.publicToken,
    status: invoice.status,
    isOverdue: isOverdueInvoice(invoice.status, invoice.dueDate, now),
    createdAt: invoice.createdAt.toISOString(),
    updatedAt: invoice.updatedAt.toISOString(),
    customer: invoice.customer,
  }
}

export async function syncOverdueInvoices(businessId: string, now = new Date()): Promise<void> {
  const today = startOfUtcDay(now)
  await prisma.invoice.updateMany({
    where: { businessId, status: 'OVERDUE', amountPaid: { gt: 0 } },
    data: { status: 'PARTIALLY_PAID' },
  })
  await prisma.invoice.updateMany({
    where: { businessId, status: 'PENDING', dueDate: { lt: today } },
    data: { status: 'OVERDUE' },
  })
  await prisma.invoice.updateMany({
    where: { businessId, status: 'OVERDUE', dueDate: { gte: today } },
    data: { status: 'PENDING' },
  })
}

async function insertInvoice(
  tx: Prisma.TransactionClient,
  businessId: string,
  currency: string,
  input: CreateInvoiceInput,
): Promise<InvoiceWithCustomer> {
  let lastError: unknown
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      return await tx.invoice.create({
        data: {
          businessId,
          customerId: input.customerId,
          invoiceNumber: input.invoiceNumber,
          description: input.description ?? null,
          amount: input.amount,
          currency: input.currency ?? currency,
          issueDate: dateOnlyToUtc(input.issueDate),
          dueDate: dateOnlyToUtc(input.dueDate),
          paymentUrl: input.paymentUrl ?? null,
          publicToken: createPublicToken(),
          status: 'DRAFT',
        },
        include: invoiceInclude,
      })
    } catch (error) {
      if (isUniqueViolation(error, 'invoiceNumber')) {
        throw new AppError(409, 'Invoice number already exists.', 'INVOICE_NUMBER_TAKEN')
      }
      if (isUniqueViolation(error, 'publicToken') && attempt === 0) {
        lastError = error
        continue
      }
      throw error
    }
  }

  throw lastError instanceof Error ? lastError : new AppError(500, 'Internal server error', 'INTERNAL_ERROR')
}

export async function createInvoice(
  business: { id: string; currency: string },
  input: CreateInvoiceInput,
): Promise<InvoiceResponse> {
  const invoice = await prisma.$transaction(async (tx) => {
    const customer = await tx.customer.findFirst({
      where: { id: input.customerId, businessId: business.id },
    })
    if (!customer) {
      throw new AppError(400, 'Customer does not belong to this business.', 'CUSTOMER_NOT_IN_BUSINESS')
    }

    const created = await insertInvoice(tx, business.id, business.currency, input)
    await recordActivity(tx, {
      businessId: business.id,
      invoiceId: created.id,
      activityType: 'INVOICE_CREATED',
      description: `Invoice ${created.invoiceNumber} created.`,
      metadata: {
        invoiceNumber: created.invoiceNumber,
        amount: decimalToString(created.amount),
        currency: created.currency,
      },
    })
    return created
  })

  return serializeInvoice(invoice)
}

export async function listInvoices(
  businessId: string,
  query: ListInvoiceQuery & { offset?: number },
): Promise<ListResult<InvoiceResponse>> {
  const now = new Date()
  await syncOverdueInvoices(businessId, now)

  const and: Prisma.InvoiceWhereInput[] = []
  if (query.status === 'OVERDUE') {
    and.push(overdueListFilter(now))
  } else if (query.status) {
    and.push({ status: query.status })
  }
  if (query.customerId) {
    and.push({ customerId: query.customerId })
  }
  if (query.dueFrom || query.dueTo) {
    and.push({
      dueDate: {
        ...(query.dueFrom ? { gte: dateOnlyToUtc(query.dueFrom) } : {}),
        ...(query.dueTo ? { lte: dateOnlyToUtc(query.dueTo) } : {}),
      },
    })
  }
  if (query.search) {
    and.push({
      OR: [
        { invoiceNumber: { contains: query.search, mode: 'insensitive' } },
        { customer: { name: { contains: query.search, mode: 'insensitive' } } },
        { customer: { email: { contains: query.search, mode: 'insensitive' } } },
      ],
    })
  }

  const where: Prisma.InvoiceWhereInput = {
    businessId,
    ...(and.length > 0 ? { AND: and } : {}),
  }

  const skip = query.offset ?? pageSkip(query.page, query.limit)

  const [total, invoices] = await Promise.all([
    prisma.invoice.count({ where }),
    prisma.invoice.findMany({
      where,
      include: invoiceInclude,
      orderBy: { createdAt: 'desc' },
      skip,
      take: query.limit,
    }),
  ])

  return {
    items: invoices.map((invoice) => serializeInvoice(invoice, now)),
    pagination: toPagination(query.page, query.limit, total),
  }
}

export async function getInvoice(businessId: string, id: string): Promise<InvoiceResponse> {
  const now = new Date()
  await syncOverdueInvoices(businessId, now)
  const invoice = await prisma.invoice.findFirst({
    where: { id, businessId },
    include: invoiceInclude,
  })
  if (!invoice) {
    throw new AppError(404, 'Invoice not found', 'INVOICE_NOT_FOUND')
  }
  return serializeInvoice(invoice, now)
}

export async function updateInvoice(
  businessId: string,
  id: string,
  input: UpdateInvoiceInput,
): Promise<InvoiceResponse> {
  const invoice = await prisma.$transaction(async (tx) => {
    const existing = await tx.invoice.findFirst({
      where: { id, businessId },
      include: {
        ...invoiceInclude,
        _count: { select: { payments: true } },
      },
    })
    if (!existing) {
      throw new AppError(404, 'Invoice not found', 'INVOICE_NOT_FOUND')
    }
    if (existing.status === 'PAID' || existing.status === 'CANCELLED') {
      throw new AppError(409, 'Paid or cancelled invoices cannot be edited.', 'INVOICE_LOCKED')
    }

    const financialChange =
      (input.amount !== undefined && !input.amount.eq(existing.amount)) ||
      (input.currency !== undefined && input.currency !== existing.currency) ||
      (input.customerId !== undefined && input.customerId !== existing.customerId) ||
      (input.invoiceNumber !== undefined && input.invoiceNumber !== existing.invoiceNumber)

    if (existing._count.payments > 0 && financialChange) {
      throw new AppError(
        409,
        'Invoices with recorded payments cannot change amount, currency, customer, or invoice number.',
        'PAYMENT_HISTORY_LOCKED',
      )
    }

    if (input.customerId && input.customerId !== existing.customerId) {
      const customer = await tx.customer.findFirst({
        where: { id: input.customerId, businessId },
      })
      if (!customer) {
        throw new AppError(400, 'Customer does not belong to this business.', 'CUSTOMER_NOT_IN_BUSINESS')
      }
    }

    const issueDate = input.issueDate ? dateOnlyToUtc(input.issueDate) : existing.issueDate
    const dueDate = input.dueDate ? dateOnlyToUtc(input.dueDate) : existing.dueDate
    if (dueDate.getTime() < issueDate.getTime()) {
      throw new AppError(400, 'Due date must be on or after the issue date.', 'VALIDATION_ERROR')
    }

    const status = reconcileInvoiceStatus(existing.status, dueDate, existing.amountPaid, new Date())

    let updated: InvoiceWithCustomer
    try {
      updated = await tx.invoice.update({
        where: { id: existing.id },
        data: {
          customerId: input.customerId,
          invoiceNumber: input.invoiceNumber,
          description: input.description,
          amount: input.amount,
          currency: input.currency,
          issueDate: input.issueDate ? issueDate : undefined,
          dueDate: input.dueDate ? dueDate : undefined,
          paymentUrl: input.paymentUrl,
          status,
        },
        include: invoiceInclude,
      })
    } catch (error) {
      if (isUniqueViolation(error, 'invoiceNumber')) {
        throw new AppError(409, 'Invoice number already exists.', 'INVOICE_NUMBER_TAKEN')
      }
      throw error
    }

    await recordActivity(tx, {
      businessId,
      invoiceId: updated.id,
      activityType: 'INVOICE_UPDATED',
      description: `Invoice ${updated.invoiceNumber} updated.`,
      metadata: { invoiceNumber: updated.invoiceNumber },
    })

    return updated
  })

  return serializeInvoice(invoice)
}

export async function deleteInvoice(businessId: string, id: string): Promise<{ id: string }> {
  const existing = await prisma.invoice.findFirst({
    where: { id, businessId },
    include: { _count: { select: { payments: true, disputes: true, paymentPromises: true } } },
  })
  if (!existing) {
    throw new AppError(404, 'Invoice not found', 'INVOICE_NOT_FOUND')
  }
  if (existing.status !== 'DRAFT') {
    throw new AppError(409, 'Only draft invoices can be deleted.', 'INVOICE_NOT_DELETABLE')
  }
  if (
    existing._count.payments > 0 ||
    existing._count.disputes > 0 ||
    existing._count.paymentPromises > 0
  ) {
    throw new AppError(409, 'Invoices with financial history cannot be deleted.', 'FINANCIAL_HISTORY_EXISTS')
  }

  await prisma.invoice.delete({ where: { id: existing.id } })
  return { id: existing.id }
}

export async function updateInvoiceStatus(
  businessId: string,
  id: string,
  input: UpdateInvoiceStatusInput,
): Promise<InvoiceResponse> {
  const invoice = await prisma.$transaction(async (tx) => {
    const existing = await tx.invoice.findFirst({ where: { id, businessId } })
    if (!existing) {
      throw new AppError(404, 'Invoice not found', 'INVOICE_NOT_FOUND')
    }

    assertManualStatusTransition(existing.status, input.status)
    if (input.status === 'CANCELLED' && existing.amountPaid.gt(0)) {
      throw new AppError(
        409,
        'Invoices with recorded payments cannot be cancelled.',
        'PAYMENT_HISTORY_EXISTS',
      )
    }

    const status =
      existing.status === 'DISPUTED' && input.status === 'PENDING'
        ? reconcileInvoiceStatus('PENDING', existing.dueDate, existing.amountPaid, new Date())
        : input.status

    const updated = await tx.invoice.update({
      where: { id: existing.id },
      data: { status },
      include: invoiceInclude,
    })

    await recordActivity(tx, {
      businessId,
      invoiceId: updated.id,
      activityType: 'INVOICE_UPDATED',
      description: `Invoice ${updated.invoiceNumber} status changed to ${updated.status}.`,
      metadata: { from: existing.status, to: updated.status },
    })

    return updated
  })

  return serializeInvoice(invoice)
}
