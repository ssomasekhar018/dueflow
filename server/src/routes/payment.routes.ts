import { Router } from 'express'
import { createPaymentHandler, listPaymentsHandler } from '../controllers/payment.controller.js'
import { requireAuth, requireBusiness } from '../middleware/auth.js'
import { validateBody, validateQuery } from '../middleware/validate.js'
import { createPaymentSchema, listPaymentSchema } from '../validators/payment.js'

export const paymentRouter = Router()

paymentRouter.use(requireAuth, requireBusiness)

paymentRouter.post('/', validateBody(createPaymentSchema), createPaymentHandler)
paymentRouter.get('/', validateQuery(listPaymentSchema), listPaymentsHandler)
