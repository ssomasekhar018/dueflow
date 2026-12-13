import { Router } from 'express'
import { listActivitiesHandler } from '../controllers/activity.controller.js'
import { requireAuth, requireBusiness } from '../middleware/auth.js'
import { validateQuery } from '../middleware/validate.js'
import { listActivitySchema } from '../validators/activity.js'

export const activityRouter = Router()

activityRouter.use(requireAuth, requireBusiness)

activityRouter.get('/', validateQuery(listActivitySchema), listActivitiesHandler)
