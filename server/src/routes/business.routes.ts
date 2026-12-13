import { Router } from 'express'
import {
  createBusinessHandler,
  getMyBusinessHandler,
  updateMyBusinessHandler,
} from '../controllers/business.controller.js'
import { requireAuth, requireBusiness } from '../middleware/auth.js'
import { validateBody } from '../middleware/validate.js'
import { createBusinessSchema, updateBusinessSchema } from '../validators/business.js'

export const businessRouter = Router()

businessRouter.post('/', requireAuth, validateBody(createBusinessSchema), createBusinessHandler)
businessRouter.get('/me', requireAuth, requireBusiness, getMyBusinessHandler)
businessRouter.put(
  '/me',
  requireAuth,
  requireBusiness,
  validateBody(updateBusinessSchema),
  updateMyBusinessHandler,
)
