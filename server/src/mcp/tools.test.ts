import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js'
import { describe, expect, it } from 'vitest'
import { AppError } from '../lib/errors.js'
import { toolFailure } from './result.js'
import { createInvoiceBatchSchema } from './schemas/invoice.schema.js'
import { updateReminderSequenceSchema } from './schemas/reminder.schema.js'
import { createDueFlowMcpServer } from './server.js'
import { scheduledFromDueDate, updateReminderSequence } from './tools/update-reminder-sequence.js'

describe('MCP tool guards and published schemas', () => {
  it('hides internal errors from tool responses', () => {
    const result = toolFailure(new Error('connect ECONNREFUSED postgres://user:secret@db.internal:5432/dueflow'))
    const text = JSON.stringify(result)
    expect(text).not.toContain('postgres://')
    expect(text).not.toContain('secret')
    expect(text).not.toContain('ECONNREFUSED')
    expect(text).toContain('INTERNAL_ERROR')
  })

  it('rejects a batch that repeats an invoice number or sets dueDate before issueDate', () => {
    const dup = createInvoiceBatchSchema.safeParse({
      invoices: [invoice('INV-1'), invoice('inv-1')],
    })
    expect(dup.success).toBe(false)
    if (!dup.success) {
      expect(dup.error.issues[0]?.message).toContain('Duplicate invoice number')
    }

    const badDate = createInvoiceBatchSchema.safeParse({
      invoices: [{ ...invoice('INV-2'), issueDate: '2026-12-20', dueDate: '2026-12-10' }],
    })
    expect(badDate.success).toBe(false)
    if (!badDate.success) {
      expect(badDate.error.issues[0]?.message).toContain('Due date must be on or after the issue date')
    }
  })

  it('accepts optional companyName in createInvoiceBatchSchema', () => {
    const parsed = createInvoiceBatchSchema.safeParse({
      createReminderSequences: true,
      invoices: [{ ...invoice('INV-3'), companyName: 'ABC Corp Pvt Ltd' }],
    })
    expect(parsed.success).toBe(true)
    if (parsed.success) {
      expect(parsed.data.invoices[0]?.companyName).toBe('ABC Corp Pvt Ltd')
    }
  })

  it('schedules a reminder from the due date without activating it', () => {
    const scheduled = scheduledFromDueDate('2026-12-20', 1)
    expect(scheduled.toISOString()).toBe('2026-12-21T09:00:00.000Z')
  })

  it('refuses to activate a reminder sequence', async () => {
    await expect(
      updateReminderSequence(
        { id: '00000000-0000-4000-8000-000000000001', currency: 'INR' },
        {
          invoiceId: '00000000-0000-4000-8000-000000000002',
          isActive: true,
          reminders: [
            {
              stage: 1,
              subject: 'Reminder',
              message: 'Please pay this invoice.',
              daysAfterDueDate: 1,
            },
          ],
        },
      ),
    ).rejects.toMatchObject({
      code: 'REMINDER_ACTIVATION_FORBIDDEN',
    } satisfies Partial<AppError>)
  })

  it('validates update_reminder_sequence stages and offsets with clear errors', () => {
    const bad = updateReminderSequenceSchema.safeParse({
      invoiceId: 'not-a-uuid',
      reminders: [],
    })
    expect(bad.success).toBe(false)
    if (!bad.success) {
      const messages = bad.error.issues.map((i) => i.message)
      expect(messages.some((m) => m.includes('UUID'))).toBe(true)
      expect(messages.some((m) => m.includes('at least 1 reminder'))).toBe(true)
    }
  })

  it('publishes complete JSON input schemas for all 5 MCP tools', async () => {
    const server = createDueFlowMcpServer({
      id: '00000000-0000-4000-8000-000000000001',
      currency: 'INR',
    })
    const client = new Client({ name: 'schema-audit', version: '0.1.0' })
    const [ct, st] = InMemoryTransport.createLinkedPair()
    await server.connect(st)
    await client.connect(ct)

    const { tools } = await client.listTools()
    const byName = new Map(tools.map((t) => [t.name, t]))

    const batchTool = byName.get('create_invoice_batch')
    expect(batchTool?.inputSchema.type).toBe('object')
    const batchProps = batchTool?.inputSchema.properties as Record<string, any>
    expect(batchProps.createReminderSequences.type).toBe('boolean')
    const itemSchema = batchProps.invoices.items
    expect(itemSchema.required).toEqual(
      expect.arrayContaining([
        'customerName',
        'customerEmail',
        'amount',
        'invoiceNumber',
        'issueDate',
        'dueDate',
      ]),
    )
    expect(itemSchema.properties.companyName.type).toBe('string')
    expect(itemSchema.properties.description.type).toBe('string')
    expect(itemSchema.properties.currency.type).toBe('string')
    expect(itemSchema.properties.paymentUrl.type).toBe('string')

    const remTool = byName.get('update_reminder_sequence')
    const remProps = remTool?.inputSchema.properties as Record<string, any>
    expect(remTool?.inputSchema.required).toEqual(expect.arrayContaining(['invoiceId', 'reminders']))
    expect(remProps.isActive.type).toBe('boolean')
    expect(remProps.reminders.items.required).toEqual(
      expect.arrayContaining(['stage', 'subject', 'message', 'daysAfterDueDate']),
    )

    const listTool = byName.get('list_invoices')
    const listProps = listTool?.inputSchema.properties as Record<string, any>
    expect(listProps.status.enum).toEqual([
      'DRAFT',
      'PENDING',
      'PARTIALLY_PAID',
      'PAID',
      'OVERDUE',
      'DISPUTED',
      'CANCELLED',
    ])

    const actTool = byName.get('get_invoice_activity')
    const actProps = actTool?.inputSchema.properties as Record<string, any>
    expect(actProps.activityType.enum).toContain('PAYMENT_PROMISED')
    expect(actProps.activityType.enum).toContain('INVOICE_DISPUTED')

    const overdueTool = byName.get('get_overdue_summary')
    const overdueProps = overdueTool?.inputSchema.properties as Record<string, any>
    expect(overdueProps.includeCustomerBreakdown.type).toBe('boolean')

    await client.close()
    await server.close()
  })
})

function invoice(invoiceNumber: string) {
  return {
    customerName: 'ABC Technologies',
    customerEmail: 'accounts@abc.example',
    amount: '25000.00',
    invoiceNumber,
    issueDate: '2026-12-13',
    dueDate: '2026-12-20',
  }
}
