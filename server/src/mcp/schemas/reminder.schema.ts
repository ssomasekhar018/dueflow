import { z } from 'zod'

const reminderStageSchema = z.object({
  stage: z.number().int().min(1).max(20),
  subject: z.string().trim().min(1).max(200),
  message: z.string().trim().min(1).max(5000),
  daysAfterDueDate: z.number().int().min(-60).max(365),
})

export const updateReminderSequenceSchema = z
  .object({
    invoiceId: z.string().uuid(),
    reminders: z.array(reminderStageSchema).min(1).max(20),
    isActive: z.boolean().optional(),
  })
  .superRefine((value, ctx) => {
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
