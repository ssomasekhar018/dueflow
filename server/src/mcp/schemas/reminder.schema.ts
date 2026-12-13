import { z } from 'zod'

const reminderStageSchema = z.object({
  stage: z
    .number()
    .int()
    .min(1, 'Stage must be at least 1')
    .max(20, 'Stage must be at most 20')
    .describe('Reminder stage number (1–20, unique per sequence)'),
  subject: z
    .string()
    .trim()
    .min(1, 'Reminder subject is required')
    .max(200)
    .describe('Email subject line for this reminder stage'),
  message: z
    .string()
    .trim()
    .min(1, 'Reminder message is required')
    .max(5000)
    .describe('Email message body for this reminder stage'),
  daysAfterDueDate: z
    .number()
    .int()
    .min(-60, 'daysAfterDueDate must be between -60 and 365')
    .max(365, 'daysAfterDueDate must be between -60 and 365')
    .describe('Days relative to invoice due date (-60 to 365; negative = before due date, 0 = due date, positive = overdue)'),
})

export const updateReminderSequenceInputSchema = z.object({
  invoiceId: z.string().uuid('Enter a valid invoice UUID').describe('UUID of the target invoice'),
  reminders: z
    .array(reminderStageSchema)
    .min(1, 'Provide at least 1 reminder stage')
    .max(20, 'At most 20 reminder stages are allowed')
    .describe('Unsent reminder stages to create or update (new stages are saved as DRAFT)'),
  isActive: z
    .boolean()
    .optional()
    .describe(
      'Optional sequence flag. Set false to pause; setting true is forbidden because owner approval is required',
    ),
})

export const updateReminderSequenceSchema = updateReminderSequenceInputSchema.superRefine(
  (value, ctx) => {
    const stages = new Set<number>()
    const offsets = new Set<number>()
    value.reminders.forEach((reminder, index) => {
      if (stages.has(reminder.stage)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['reminders', index, 'stage'],
          message: 'Duplicate reminder stage',
        })
      }
      stages.add(reminder.stage)
      if (offsets.has(reminder.daysAfterDueDate)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['reminders', index, 'daysAfterDueDate'],
          message: 'Two reminders would be scheduled at the same time',
        })
      }
      offsets.add(reminder.daysAfterDueDate)
    })
  })

export type UpdateReminderSequenceInput = z.infer<typeof updateReminderSequenceSchema>
