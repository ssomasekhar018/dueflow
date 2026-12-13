import { Prisma } from '@prisma/client'
import { prisma } from '../../config/prisma.js'
import { dateOnlyToString } from '../../lib/dates.js'
import { isOverdueInvoice } from '../../lib/invoice-rules.js'
import { decimalToString } from '../../lib/money.js'
import { syncOverdueInvoices } from '../../services/invoice.service.js'
import type { McpBusiness } from '../auth.js'
import type { OverdueSummaryInput } from '../schemas/invoice.schema.js'
import { toolResult } from '../result.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'

const UNPAID = ['PENDING', 'PARTIALLY_PAID', 'OVERDUE', 'DISPUTED'] as const

export async function getOverdueSummary(
  business: McpBusiness,
  input: OverdueSummaryInput,
): Promise<CallToolResult> {
  const now = new Date()
  await syncOverdueInvoices(business.id, now)

  const invoices = await prisma.invoice.findMany({
    where: {
      businessId: business.id,
      status: { in: [...UNPAID] },
    },
    select: {
      id: true,
      invoiceNumber: true,
      amount: true,
      amountPaid: true,
      currency: true,
      dueDate: true,
      status: true,
      customer: { select: { id: true, name: true } },
    },
    orderBy: { dueDate: 'asc' },
  })

  const totals = new Map<string, { outstanding: Prisma.Decimal; overdue: Prisma.Decimal; unpaidCount: number; overdueCount: number }>()
  const customers = new Map<string, { customerId: string; customerName: string; overdue: Prisma.Decimal; invoiceCount: number }>()
  let oldest: {
    id: string
    invoiceNumber: string
    dueDate: string
    remaining: string
    currency: string
    customerName: string
  } | null = null

  for (const invoice of invoices) {
    const remaining = invoice.amount.minus(invoice.amountPaid)
    const overdue = isOverdueInvoice(invoice.status, invoice.dueDate, now)
    const bucket = totals.get(invoice.currency) ?? {
      outstanding: new Prisma.Decimal(0),
      overdue: new Prisma.Decimal(0),
      unpaidCount: 0,
      overdueCount: 0,
    }
    bucket.outstanding = bucket.outstanding.plus(remaining)
    bucket.unpaidCount += 1
    if (overdue) {
      bucket.overdue = bucket.overdue.plus(remaining)
      bucket.overdueCount += 1
      const row = customers.get(invoice.customer.id) ?? {
        customerId: invoice.customer.id,
        customerName: invoice.customer.name,
        overdue: new Prisma.Decimal(0),
        invoiceCount: 0,
      }
      row.overdue = row.overdue.plus(remaining)
      row.invoiceCount += 1
      customers.set(invoice.customer.id, row)
      if (!oldest) {
        oldest = {
          id: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          dueDate: dateOnlyToString(invoice.dueDate),
          remaining: decimalToString(remaining),
          currency: invoice.currency,
          customerName: invoice.customer.name,
        }
      }
    }
    totals.set(invoice.currency, bucket)
  }

  return toolResult({
    success: true,
    message: 'Overdue summary retrieved successfully',
    data: {
      totals: [...totals.entries()].map(([currency, bucket]) => ({
        currency,
        outstanding: decimalToString(bucket.outstanding),
        overdue: decimalToString(bucket.overdue),
        unpaidCount: bucket.unpaidCount,
        overdueCount: bucket.overdueCount,
      })),
      unpaidCount: invoices.length,
      overdueCount: [...totals.values()].reduce((sum, bucket) => sum + bucket.overdueCount, 0),
      oldestOverdueInvoice: oldest,
      ...(input.includeCustomerBreakdown
        ? {
            customerBreakdown: [...customers.values()].map((row) => ({
              customerId: row.customerId,
              customerName: row.customerName,
              overdue: decimalToString(row.overdue),
              invoiceCount: row.invoiceCount,
            })),
          }
        : {}),
    },
  })
}
