import { ReminderStatus } from '@prisma/client'
import { z } from 'zod'
import { atLeastOneField, dateTimeSchema, paginationSchema } from './common.js'

const editableStatus = z.enum([
  'DRAFT',
  'PENDING_APPROVAL',
  'APPROVED',
  'SCHEDULED',
  'PAUSED',
  'CANCELLED',
])

export const createReminderSchema = z.object({
  invoiceId: z.string().uuid('Enter a valid invoice id'),
  stage: z.number().int().min(1).max(20),
  subject: z.string().trim().min(1).max(200),
  message: z.string().trim().min(1).max(5000),
  scheduledAt: dateTimeSchema,
  status: editableStatus.default('DRAFT'),
})

export const updateReminderSchema = z
  .object({
    stage: z.number().int().min(1).max(20).optional(),
    subject: z.string().trim().min(1).max(200).optional(),
    message: z.string().trim().min(1).max(5000).optional(),
    scheduledAt: dateTimeSchema.optional(),
    status: editableStatus.optional(),
  })
  .superRefine(atLeastOneField)

export const listReminderSchema = paginationSchema.extend({
  invoiceId: z.string().uuid().optional(),
  status: z.nativeEnum(ReminderStatus).optional(),
})

export const approveReminderSchema = z.object({
  scheduleImmediately: z.boolean().default(true),
})

export type CreateReminderInput = z.infer<typeof createReminderSchema>
export type UpdateReminderInput = z.infer<typeof updateReminderSchema>
export type ListReminderQuery = z.infer<typeof listReminderSchema>
export type ApproveReminderInput = z.infer<typeof approveReminderSchema>
