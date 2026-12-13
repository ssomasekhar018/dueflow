import { Router } from 'express'
import {
  approveReminderHandler,
  cancelReminderHandler,
  createReminderHandler,
  listRemindersHandler,
  pauseReminderHandler,
  previewReminderHandler,
  resumeReminderHandler,
  updateReminderHandler,
} from '../controllers/reminder.controller.js'
import { requireAuth, requireBusiness } from '../middleware/auth.js'
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js'
import { idParamSchema } from '../validators/common.js'
import {
  approveReminderSchema,
  createReminderSchema,
  listReminderSchema,
  updateReminderSchema,
} from '../validators/reminder.js'

export const reminderRouter = Router()

reminderRouter.use(requireAuth, requireBusiness)

reminderRouter.post('/', validateBody(createReminderSchema), createReminderHandler)
reminderRouter.get('/', validateQuery(listReminderSchema), listRemindersHandler)
reminderRouter.get('/:id/preview', validateParams(idParamSchema), previewReminderHandler)
reminderRouter.put(
  '/:id',
  validateParams(idParamSchema),
  validateBody(updateReminderSchema),
  updateReminderHandler,
)
reminderRouter.patch(
  '/:id/approve',
  validateParams(idParamSchema),
  validateBody(approveReminderSchema),
  approveReminderHandler,
)
reminderRouter.patch('/:id/pause', validateParams(idParamSchema), pauseReminderHandler)
reminderRouter.patch('/:id/resume', validateParams(idParamSchema), resumeReminderHandler)
reminderRouter.patch('/:id/cancel', validateParams(idParamSchema), cancelReminderHandler)
