import { z } from 'zod'
import { currencySchema, dateOnlySchema, emailSchema, moneySchema } from '../../validators/common.js'

export const mcpInvoiceInputSchema = z.object({
  customerName: z.string().trim().min(1).max(160),
  customerEmail: emailSchema,
  amount: moneySchema,
  currency: currencySchema.optional(),
  invoiceNumber: z.string().trim().min(1).max(40),
  description: z.string().trim().min(1).max(5000).optional(),
  issueDate: dateOnlySchema,
  dueDate: dateOnlySchema,
  paymentUrl: z.string().trim().url().max(2000).optional(),
})

export const createInvoiceBatchSchema = z
  .object({
    invoices: z.array(mcpInvoiceInputSchema).min(1).max(25),
    createReminderSequences: z.boolean().default(false),
  })
  .superRefine((value, ctx) => {
    const seen = new Set<string>()
    value.invoices.forEach((invoice, index) => {
      const key = invoice.invoiceNumber.toLowerCase()
      if (seen.has(key)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['invoices', index, 'invoiceNumber'],
          message: 'Duplicate invoice number in this batch',
        })
      }
      seen.add(key)
      if (invoice.dueDate < invoice.issueDate) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['invoices', index, 'dueDate'],
          message: 'Due date must be on or after the issue date',
        })
      }
    })
  })

export const listInvoicesSchema = z.object({
  status: z
    .enum(['DRAFT', 'PENDING', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'DISPUTED', 'CANCELLED'])
    .optional(),
  search: z.string().trim().min(1).max(100).optional(),
  limit: z.number().int().min(1).max(100).default(20),
  offset: z.number().int().min(0).max(10_000).default(0),
})

export const overdueSummarySchema = z.object({
  includeCustomerBreakdown: z.boolean().default(false),
})

export type CreateInvoiceBatchInput = z.infer<typeof createInvoiceBatchSchema>
export type ListInvoicesInput = z.infer<typeof listInvoicesSchema>
export type OverdueSummaryInput = z.infer<typeof overdueSummarySchema>
