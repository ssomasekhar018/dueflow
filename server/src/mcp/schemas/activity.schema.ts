import { z } from 'zod'
import { ACTIVITY_TYPES } from '../../constants/activity.js'

export const invoiceActivitySchema = z.object({
  invoiceId: z.string().uuid().optional(),
  activityType: z.enum(ACTIVITY_TYPES).optional(),
  limit: z.number().int().min(1).max(100).default(20),
})

export type InvoiceActivityInput = z.infer<typeof invoiceActivitySchema>
