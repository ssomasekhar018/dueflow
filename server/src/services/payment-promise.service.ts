import { prisma } from '../config/prisma.js'
import { dateOnlyToString } from '../lib/dates.js'
import { pageSkip, toPagination } from '../lib/pagination.js'
import type { ListResult } from '../types/api.js'

export type PaymentPromiseResponse = {
  id: string
  invoiceId: string
  invoiceNumber: string
  customerName: string
  promisedDate: string
  customerNote: string | null
  status: string
  createdAt: string
}

export async function listPaymentPromises(
  businessId: string,
  page = 1,
  limit = 20,
): Promise<ListResult<PaymentPromiseResponse>> {
  const where = { invoice: { businessId } }
  const [total, promises] = await Promise.all([
    prisma.paymentPromise.count({ where }),
    prisma.paymentPromise.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: pageSkip(page, limit),
      take: limit,
      select: {
        id: true,
        invoiceId: true,
        promisedDate: true,
        customerNote: true,
        status: true,
        createdAt: true,
        invoice: {
          select: {
            invoiceNumber: true,
            customer: { select: { name: true } },
          },
        },
      },
    }),
  ])

  return {
    items: promises.map((p) => ({
      id: p.id,
      invoiceId: p.invoiceId,
      invoiceNumber: p.invoice.invoiceNumber,
      customerName: p.invoice.customer.name,
      promisedDate: dateOnlyToString(p.promisedDate),
      customerNote: p.customerNote,
      status: p.status,
      createdAt: p.createdAt.toISOString(),
    })),
    pagination: toPagination(page, limit, total),
  }
}
