import { describe, expect, it } from 'vitest'
import { AppError } from '../lib/errors.js'
import { toolFailure } from './result.js'
import { createInvoiceBatchSchema } from './schemas/invoice.schema.js'
import { scheduledFromDueDate, updateReminderSequence } from './tools/update-reminder-sequence.js'

describe('MCP tool guards', () => {
  it('hides internal errors from tool responses', () => {
    const result = toolFailure(new Error('connect ECONNREFUSED postgres://user:secret@db.internal:5432/dueflow'))
    const text = JSON.stringify(result)
    expect(text).not.toContain('postgres://')
    expect(text).not.toContain('secret')
    expect(text).not.toContain('ECONNREFUSED')
    expect(text).toContain('INTERNAL_ERROR')
  })

  it('rejects a batch that repeats an invoice number', () => {
    const parsed = createInvoiceBatchSchema.safeParse({
      invoices: [
        invoice('INV-1'),
        invoice('inv-1'),
      ],
    })
    expect(parsed.success).toBe(false)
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
