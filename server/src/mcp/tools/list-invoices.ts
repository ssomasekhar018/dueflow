import { Prisma } from '@prisma/client'
import { decimalToString } from '../../lib/money.js'
import { listInvoices } from '../../services/invoice.service.js'
import type { McpBusiness } from '../auth.js'
import type { ListInvoicesInput } from '../schemas/invoice.schema.js'
import { toolResult } from '../result.js'
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js'

export async function listBusinessInvoices(
  business: McpBusiness,
  input: ListInvoicesInput,
): Promise<CallToolResult> {
  const result = await listInvoices(business.id, {
    page: Math.floor(input.offset / input.limit) + 1,
    limit: input.limit,
    offset: input.offset,
    search: input.search,
    status: input.status,
  })

  return toolResult({
    success: true,
    message: 'Invoices retrieved successfully',
    data: {
      invoices: result.items.map((invoice) => {
        const remaining = new Prisma.Decimal(invoice.amount).minus(invoice.amountPaid)
        return {
          id: invoice.id,
          invoiceNumber: invoice.invoiceNumber,
          status: invoice.status,
          isOverdue: invoice.isOverdue,
          currency: invoice.currency,
          amount: invoice.amount,
          amountPaid: invoice.amountPaid,
          remaining: decimalToString(remaining),
          issueDate: invoice.issueDate,
          dueDate: invoice.dueDate,
          customerName: invoice.customer.name,
        }
      }),
      pagination: {
        limit: input.limit,
        offset: input.offset,
        total: result.pagination.total,
      },
    },
  })
}
