import { z } from 'zod'
import { dateTimeSchema, moneySchema, paginationSchema } from './common.js'

export const createPaymentSchema = z.object({
  invoiceId: z.string().uuid('Enter a valid invoice id'),
  amount: moneySchema,
  paymentMethod: z.string().trim().min(1).max(40),
  transactionReference: z.string().trim().min(1).max(120).optional(),
  paymentDate: dateTimeSchema.optional(),
})

export const listPaymentSchema = paginationSchema.extend({
  invoiceId: z.string().uuid().optional(),
})

export type CreatePaymentInput = z.infer<typeof createPaymentSchema>
export type ListPaymentQuery = z.infer<typeof listPaymentSchema>
