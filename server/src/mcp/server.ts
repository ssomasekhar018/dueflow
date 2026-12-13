import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { AppError } from '../lib/errors.js'
import type { McpBusiness } from './auth.js'
import {
  createInvoiceBatchInputSchema,
  createInvoiceBatchSchema,
  listInvoicesSchema,
  overdueSummarySchema,
} from './schemas/invoice.schema.js'
import {
  updateReminderSequenceInputSchema,
  updateReminderSequenceSchema,
} from './schemas/reminder.schema.js'
import { invoiceActivitySchema } from './schemas/activity.schema.js'
import { createInvoiceBatch } from './tools/create-invoice-batch.js'
import { listBusinessInvoices } from './tools/list-invoices.js'
import { getOverdueSummary } from './tools/get-overdue-summary.js'
import { updateReminderSequence } from './tools/update-reminder-sequence.js'
import { getInvoiceActivity } from './tools/get-invoice-activity.js'
import { toolFailure } from './result.js'

export function createDueFlowMcpServer(business: McpBusiness): McpServer {
  const server = new McpServer({
    name: 'dueflow',
    version: '0.1.0',
  })

  server.registerTool(
    'create_invoice_batch',
    {
      title: 'Create invoices',
      description:
        'Creates invoices for the authenticated business. Matches customers by email, creates a customer when needed, and can store a draft reminder. Does not send email.',
      inputSchema: createInvoiceBatchInputSchema,
    },
    async (args) => {
      try {
        const parsed = createInvoiceBatchSchema.safeParse(args)
        if (!parsed.success) {
          throw new AppError(
            400,
            parsed.error.issues[0]?.message ?? 'Invalid invoice batch input.',
            'VALIDATION_ERROR',
            parsed.error.issues,
          )
        }
        return await createInvoiceBatch(business, parsed.data)
      } catch (error) {
        return toolFailure(error)
      }
    },
  )

  server.registerTool(
    'list_invoices',
    {
      title: 'List invoices',
      description:
        'Lists invoices for the authenticated business. Supports status, search, and pagination. Amounts include the remaining balance.',
      inputSchema: listInvoicesSchema,
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      try {
        return await listBusinessInvoices(business, args)
      } catch (error) {
        return toolFailure(error)
      }
    },
  )

  server.registerTool(
    'get_overdue_summary',
    {
      title: 'Overdue summary',
      description:
        'Calculates outstanding and overdue totals from the authenticated business invoices.',
      inputSchema: overdueSummarySchema,
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      try {
        return await getOverdueSummary(business, args)
      } catch (error) {
        return toolFailure(error)
      }
    },
  )

  server.registerTool(
    'update_reminder_sequence',
    {
      title: 'Update reminder sequence',
      description:
        'Edits unsent reminder stages for an invoice owned by the authenticated business. New reminders stay in draft. Claude cannot activate or send reminders.',
      inputSchema: updateReminderSequenceInputSchema,
    },
    async (args) => {
      try {
        const parsed = updateReminderSequenceSchema.safeParse(args)
        if (!parsed.success) {
          throw new AppError(
            400,
            parsed.error.issues[0]?.message ?? 'Invalid reminder sequence input.',
            'VALIDATION_ERROR',
            parsed.error.issues,
          )
        }
        return await updateReminderSequence(business, parsed.data)
      } catch (error) {
        return toolFailure(error)
      }
    },
  )

  server.registerTool(
    'get_invoice_activity',
    {
      title: 'Invoice activity',
      description:
        'Returns payments, promises, disputes, reminders, and activity for the authenticated business.',
      inputSchema: invoiceActivitySchema,
      annotations: { readOnlyHint: true },
    },
    async (args) => {
      try {
        return await getInvoiceActivity(business, args)
      } catch (error) {
        return toolFailure(error)
      }
    },
  )

  return server
}
