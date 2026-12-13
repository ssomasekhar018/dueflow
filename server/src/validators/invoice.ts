import { InvoiceStatus } from '@prisma/client'
import { z } from 'zod'
import { currencySchema, dateOnlySchema, moneySchema, paginationSchema } from './common.js'

const invoiceFields = {
  customerId: z.string().uuid('Enter a valid customer id'),
  invoiceNumber: z.string().trim().min(1).max(40),
  description: z.string().trim().min(1).max(5000).nullable().optional(),
  amount: moneySchema,
  currency: currencySchema.optional(),
  issueDate: dateOnlySchema,
  dueDate: dateOnlySchema,
  paymentUrl: z.string().trim().url('Enter a valid payment URL').max(2000).nullable().optional(),
}

export const createInvoiceSchema = z
  .object({
    customerId: invoiceFields.customerId,
    invoiceNumber: invoiceFields.invoiceNumber,
    description: invoiceFields.description,
    amount: invoiceFields.amount,
    currency: invoiceFields.currency,
    issueDate: invoiceFields.issueDate,
    dueDate: invoiceFields.dueDate,
    paymentUrl: invoiceFields.paymentUrl,
  })
  .superRefine((value, ctx) => {
    if (value.dueDate < value.issueDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dueDate'],
        message: 'Due date must be on or after the issue date',
      })
    }
  })

export const updateInvoiceSchema = z
  .object({
    customerId: invoiceFields.customerId.optional(),
    invoiceNumber: invoiceFields.invoiceNumber.optional(),
    description: invoiceFields.description,
    amount: invoiceFields.amount.optional(),
    currency: invoiceFields.currency,
    issueDate: invoiceFields.issueDate.optional(),
    dueDate: invoiceFields.dueDate.optional(),
    paymentUrl: invoiceFields.paymentUrl,
  })
  .superRefine((value, ctx) => {
    const hasValue = Object.values(value).some((item) => item !== undefined)
    if (!hasValue) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Provide at least one field to update',
      })
    }
    if (value.issueDate && value.dueDate && value.dueDate < value.issueDate) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['dueDate'],
        message: 'Due date must be on or after the issue date',
      })
    }
  })

export const updateInvoiceStatusSchema = z.object({
  status: z.nativeEnum(InvoiceStatus),
})

export const listInvoiceSchema = paginationSchema.extend({
  status: z.nativeEnum(InvoiceStatus).optional(),
  customerId: z.string().uuid().optional(),
  dueFrom: dateOnlySchema.optional(),
  dueTo: dateOnlySchema.optional(),
}).superRefine((value, ctx) => {
  if (value.dueFrom && value.dueTo && value.dueTo < value.dueFrom) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['dueTo'],
      message: 'dueTo must be on or after dueFrom',
    })
  }
})

export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>
export type UpdateInvoiceInput = z.infer<typeof updateInvoiceSchema>
export type UpdateInvoiceStatusInput = z.infer<typeof updateInvoiceStatusSchema>
export type ListInvoiceQuery = z.infer<typeof listInvoiceSchema>
