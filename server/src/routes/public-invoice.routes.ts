import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import {
  createDisputeHandler,
  createPaymentPromiseHandler,
  getPublicInvoiceHandler,
} from '../controllers/public-invoice.controller.js'
import { validateBody } from '../middleware/validate.js'
import { createDisputeSchema, createPaymentPromiseSchema } from '../validators/public.js'

const publicRateLimit = rateLimit({
  windowMs: 60_000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many requests. Please try again shortly.',
    error: { code: 'RATE_LIMITED' },
  },
})

export const publicInvoiceRouter = Router()

publicInvoiceRouter.use(publicRateLimit)

publicInvoiceRouter.get('/:token', getPublicInvoiceHandler)
publicInvoiceRouter.post(
  '/:token/payment-promise',
  validateBody(createPaymentPromiseSchema),
  createPaymentPromiseHandler,
)
publicInvoiceRouter.post(
  '/:token/dispute',
  validateBody(createDisputeSchema),
  createDisputeHandler,
)
