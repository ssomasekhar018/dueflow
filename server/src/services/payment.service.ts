import type { Invoice, Prisma } from '@prisma/client'
import { prisma } from '../config/prisma.js'
import { AppError } from '../lib/errors.js'
import { applyPaymentAmount } from '../lib/invoice-rules.js'
import { decimalToString } from '../lib/money.js'
import { pageSkip, toPagination } from '../lib/pagination.js'
import { isUniqueViolation } from '../lib/prisma-errors.js'
import type { ListResult } from '../types/api.js'
import type { CreatePaymentInput, ListPaymentQuery } from '../validators/payment.js'
import { recordActivity } from './activity-log.service.js'

const PAYABLE: readonly Invoice['status'][] = ['PENDING', 'OVERDUE', 'PARTIALLY_PAID', 'DISPUTED']

export type PaymentResponse = {
  id: string
  invoiceId: string
  invoiceNumber: string
  amount: string
  currency: string
  paymentMethod: string
  transactionReference: string | null
  paymentDate: string
  verificationStatus: 'PENDING' | 'VERIFIED' | 'FAILED'
  source: 'manual' | 'verified' | 'failed'
  createdAt: string
}

type PaymentWithInvoice = Prisma.PaymentGetPayload<{
  include: {
    invoice: { select: { invoiceNumber: true; currency: true } }
  }
}>

function paymentSource(status: PaymentResponse['verificationStatus']): PaymentResponse['source'] {
  if (status === 'VERIFIED') return 'verified'
  if (status === 'FAILED') return 'failed'
  return 'manual'
}

function serializePayment(payment: PaymentWithInvoice): PaymentResponse {
  return {
    id: payment.id,
    invoiceId: payment.invoiceId,
    invoiceNumber: payment.invoice.invoiceNumber,
    amount: decimalToString(payment.amount),
    currency: payment.invoice.currency,
    paymentMethod: payment.paymentMethod,
    transactionReference: payment.transactionReference,
    paymentDate: payment.paymentDate.toISOString(),
    verificationStatus: payment.verificationStatus,
    source: paymentSource(payment.verificationStatus),
    createdAt: payment.createdAt.toISOString(),
  }
}

export async function recordPayment(
  businessId: string,
  input: CreatePaymentInput,
): Promise<PaymentResponse> {
  try {
    const payment = await prisma.$transaction(async (tx) => {
      const invoice = await tx.invoice.findFirst({
        where: { id: input.invoiceId, businessId },
      })
      if (!invoice) {
        throw new AppError(404, 'Invoice not found.', 'INVOICE_NOT_FOUND')
      }
      if (!PAYABLE.includes(invoice.status)) {
        throw new AppError(409, 'This invoice cannot accept a payment.', 'INVOICE_NOT_PAYABLE')
      }

      if (input.transactionReference) {
        const duplicate = await tx.payment.findFirst({
          where: {
            invoice: { businessId },
            transactionReference: input.transactionReference,
          },
          select: { id: true },
        })
        if (duplicate) {
          throw new AppError(
            409,
            'A payment with this transaction reference already exists.',
            'DUPLICATE_TRANSACTION_REFERENCE',
          )
        }
      }

      const result = applyPaymentAmount(invoice.amount, invoice.amountPaid, input.amount)
      const updated = await tx.invoice.updateMany({
        where: {
          id: invoice.id,
          businessId,
          amountPaid: invoice.amountPaid,
          status: invoice.status,
        },
        data: {
          amountPaid: result.amountPaid,
          status: result.status,
        },
      })
      if (updated.count !== 1) {
        throw new AppError(
          409,
          'The invoice changed while the payment was being recorded. Retry the request.',
          'PAYMENT_CONFLICT',
        )
      }

      const created = await tx.payment.create({
        data: {
          invoiceId: invoice.id,
          amount: input.amount,
          paymentMethod: input.paymentMethod,
          transactionReference: input.transactionReference ?? null,
          paymentDate: input.paymentDate ?? new Date(),
          verificationStatus: 'PENDING',
        },
        include: {
          invoice: { select: { invoiceNumber: true, currency: true } },
        },
      })

      await recordActivity(tx, {
        businessId,
        invoiceId: invoice.id,
        activityType: 'PAYMENT_RECORDED',
        description: `Payment of ${decimalToString(input.amount)} ${invoice.currency} recorded for ${invoice.invoiceNumber}.`,
        metadata: {
          paymentId: created.id,
          amount: decimalToString(input.amount),
          source: 'manual',
          verificationStatus: 'PENDING',
        },
      })

      if (result.status === 'PAID') {
        await recordActivity(tx, {
          businessId,
          invoiceId: invoice.id,
          activityType: 'INVOICE_MARKED_PAID',
          description: `Invoice ${invoice.invoiceNumber} marked paid.`,
          metadata: { amountPaid: decimalToString(result.amountPaid) },
        })
      }

      return created
    })

    return serializePayment(payment)
  } catch (error) {
    if (isUniqueViolation(error, 'transactionReference')) {
      throw new AppError(
        409,
        'A payment with this transaction reference already exists.',
        'DUPLICATE_TRANSACTION_REFERENCE',
      )
    }
    throw error
  }
}

export async function listPayments(
  businessId: string,
  query: ListPaymentQuery,
): Promise<ListResult<PaymentResponse>> {
  const where: Prisma.PaymentWhereInput = {
    invoice: {
      businessId,
      ...(query.invoiceId ? { id: query.invoiceId } : {}),
    },
  }

  const [total, payments] = await Promise.all([
    prisma.payment.count({ where }),
    prisma.payment.findMany({
      where,
      include: { invoice: { select: { invoiceNumber: true, currency: true } } },
      orderBy: { paymentDate: 'desc' },
      skip: pageSkip(query.page, query.limit),
      take: query.limit,
    }),
  ])

  return {
    items: payments.map(serializePayment),
    pagination: toPagination(query.page, query.limit, total),
  }
}
