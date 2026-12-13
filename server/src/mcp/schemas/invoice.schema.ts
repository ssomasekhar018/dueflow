import { z } from 'zod'
import { currencySchema, dateOnlySchema, emailSchema, moneySchema } from '../../validators/common.js'

const mcpInvoiceJsonSchema = z.object({
  customerName: z
    .string()
    .trim()
    .min(1, 'Customer name is required')
    .max(160)
    .describe('Full name of the customer contact'),
  customerEmail: z
    .string()
    .trim()
    .email('Enter a valid email address')
    .max(254)
    .describe('Customer email address used to match or create the customer'),
  companyName: z
    .string()
    .trim()
    .min(1)
    .max(160)
    .optional()
    .describe('Optional customer company or organization name'),
  amount: z
    .union([z.string(), z.number()])
    .describe('Positive invoice total with up to 2 decimal places (string or number, e.g. "25000.00")'),
  currency: z
    .string()
    .trim()
    .regex(/^[A-Za-z]{3}$/, 'Use a 3-letter currency code')
    .optional()
    .describe('3-letter ISO currency code (e.g. INR, USD). Defaults to the business currency'),
  invoiceNumber: z
    .string()
    .trim()
    .min(1, 'Invoice number is required')
    .max(40)
    .describe('Unique invoice number within the business (e.g. INV-1001)'),
  description: z
    .string()
    .trim()
    .min(1)
    .max(5000)
    .optional()
    .describe('Optional line-item or scope description'),
  issueDate: dateOnlySchema.describe('Invoice issue date in YYYY-MM-DD format'),
  dueDate: dateOnlySchema.describe('Invoice due date in YYYY-MM-DD format (on or after issueDate)'),
  paymentUrl: z
    .string()
    .trim()
    .url('Payment URL must be a valid http/https URL')
    .max(2000)
    .optional()
    .describe('Optional external payment link shown to the customer'),
})

export const createInvoiceBatchInputSchema = z.object({
  invoices: z
    .array(mcpInvoiceJsonSchema)
    .min(1, 'Provide at least 1 invoice')
    .max(25, 'At most 25 invoices can be created per batch')
    .describe('List of 1 to 25 invoices to create'),
  createReminderSequences: z
    .boolean()
    .default(false)
    .describe('When true, creates a stage-1 DRAFT reminder for each created invoice'),
})

export const mcpInvoiceInputSchema = z.object({
  customerName: z
    .string()
    .trim()
    .min(1, 'Customer name is required')
    .max(160)
    .describe('Full name of the customer contact'),
  customerEmail: emailSchema.describe('Customer email address used to match or create the customer'),
  companyName: z
    .string()
    .trim()
    .min(1)
    .max(160)
    .optional()
    .describe('Optional customer company or organization name'),
  amount: moneySchema.describe(
    'Positive invoice total with up to 2 decimal places (string or number, e.g. "25000.00")',
  ),
  currency: currencySchema
    .optional()
    .describe('3-letter ISO currency code (e.g. INR, USD). Defaults to the business currency'),
  invoiceNumber: z
    .string()
    .trim()
    .min(1, 'Invoice number is required')
    .max(40)
    .describe('Unique invoice number within the business (e.g. INV-1001)'),
  description: z
    .string()
    .trim()
    .min(1)
    .max(5000)
    .optional()
    .describe('Optional line-item or scope description'),
  issueDate: dateOnlySchema.describe('Invoice issue date in YYYY-MM-DD format'),
  dueDate: dateOnlySchema.describe('Invoice due date in YYYY-MM-DD format (on or after issueDate)'),
  paymentUrl: z
    .string()
    .trim()
    .url('Payment URL must be a valid http/https URL')
    .max(2000)
    .optional()
    .describe('Optional external payment link shown to the customer'),
})

export const createInvoiceBatchSchema = z
  .object({
    invoices: z
      .array(mcpInvoiceInputSchema)
      .min(1, 'Provide at least 1 invoice')
      .max(25, 'At most 25 invoices can be created per batch')
      .describe('List of 1 to 25 invoices to create'),
    createReminderSequences: z
      .boolean()
      .default(false)
      .describe('When true, creates a stage-1 DRAFT reminder for each created invoice'),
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
    .optional()
    .describe('Optional invoice status filter'),
  search: z
    .string()
    .trim()
    .min(1)
    .max(100)
    .optional()
    .describe('Optional search query matching invoice number, customer name, or customer email'),
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .default(20)
    .describe('Maximum number of invoices to return (1–100, default 20)'),
  offset: z
    .number()
    .int()
    .min(0)
    .max(10_000)
    .default(0)
    .describe('Zero-based offset for pagination (default 0)'),
})

export const overdueSummarySchema = z.object({
  includeCustomerBreakdown: z
    .boolean()
    .default(false)
    .describe('When true, includes overdue totals grouped by customer'),
})

export type CreateInvoiceBatchInput = z.infer<typeof createInvoiceBatchSchema>
export type ListInvoicesInput = z.infer<typeof listInvoicesSchema>
export type OverdueSummaryInput = z.infer<typeof overdueSummarySchema>
