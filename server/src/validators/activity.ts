import { z } from 'zod'
import { ACTIVITY_TYPES } from '../constants/activity.js'
import { paginationSchema } from './common.js'

export const listActivitySchema = paginationSchema.extend({
  invoiceId: z.string().uuid().optional(),
  activityType: z.enum(ACTIVITY_TYPES).optional(),
})

export type ListActivityQuery = z.infer<typeof listActivitySchema>
