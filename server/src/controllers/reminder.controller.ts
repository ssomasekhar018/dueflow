import type { Request, Response } from 'express'
import { sendSuccess } from '../lib/response.js'
import {
  approveReminder,
  cancelReminder,
  createReminder,
  listReminders,
  pauseReminder,
  previewReminder,
  resumeReminder,
  updateReminder,
} from '../services/reminder.service.js'
import type { ApproveReminderInput, ListReminderQuery } from '../validators/reminder.js'

export async function createReminderHandler(req: Request, res: Response): Promise<void> {
  const reminder = await createReminder(req.business!.id, req.body)
  sendSuccess(res, 201, 'Reminder created successfully', reminder)
}

export async function listRemindersHandler(req: Request, res: Response): Promise<void> {
  const result = await listReminders(req.business!.id, req.queryData as ListReminderQuery)
  sendSuccess(res, 200, 'Reminders retrieved successfully', result)
}

export async function previewReminderHandler(req: Request, res: Response): Promise<void> {
  const preview = await previewReminder(req.business!.id, req.params.id as string)
  sendSuccess(res, 200, 'Reminder preview generated successfully', preview)
}

export async function updateReminderHandler(req: Request, res: Response): Promise<void> {
  const reminder = await updateReminder(req.business!.id, req.params.id as string, req.body)
  sendSuccess(res, 200, 'Reminder updated successfully', reminder)
}

export async function approveReminderHandler(req: Request, res: Response): Promise<void> {
  const body = (req.body ?? {}) as Partial<ApproveReminderInput>
  const reminder = await approveReminder(
    req.business!.id,
    req.params.id as string,
    body.scheduleImmediately ?? true,
  )
  sendSuccess(res, 200, 'Reminder approved successfully', reminder)
}

export async function pauseReminderHandler(req: Request, res: Response): Promise<void> {
  const reminder = await pauseReminder(req.business!.id, req.params.id as string)
  sendSuccess(res, 200, 'Reminder paused successfully', reminder)
}

export async function resumeReminderHandler(req: Request, res: Response): Promise<void> {
  const reminder = await resumeReminder(req.business!.id, req.params.id as string)
  sendSuccess(res, 200, 'Reminder resumed successfully', reminder)
}

export async function cancelReminderHandler(req: Request, res: Response): Promise<void> {
  const reminder = await cancelReminder(req.business!.id, req.params.id as string)
  sendSuccess(res, 200, 'Reminder cancelled successfully', reminder)
}
