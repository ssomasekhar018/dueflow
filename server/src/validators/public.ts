import { z } from 'zod'
import { dateOnlySchema } from './common.js'

export const createPaymentPromiseSchema = z.object({
  promisedDate: dateOnlySchema,
  customerNote: z.string().trim().max(1000).optional(),
})

export const createDisputeSchema = z.object({
  reason: z.string().trim().min(3, 'Enter a dispute reason').max(160),
  description: z.string().trim().max(2000).optional(),
})

export type CreatePaymentPromiseInput = z.infer<typeof createPaymentPromiseSchema>
export type CreateDisputeInput = z.infer<typeof createDisputeSchema>
