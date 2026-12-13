import { z } from 'zod'
import { ACTIVITY_TYPES } from '../../constants/activity.js'

export const invoiceActivitySchema = z.object({
  invoiceId: z
    .string()
    .uuid('Enter a valid invoice UUID')
    .optional()
    .describe('Optional invoice UUID to scope activity to a single invoice'),
  activityType: z
    .enum(ACTIVITY_TYPES)
    .optional()
    .describe('Optional activity type filter'),
  limit: z
    .number()
    .int()
    .min(1)
    .max(100)
    .default(20)
    .describe('Maximum number of records per section (1–100, default 20)'),
})

export type InvoiceActivityInput = z.infer<typeof invoiceActivitySchema>
