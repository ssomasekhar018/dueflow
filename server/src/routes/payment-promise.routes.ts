import { Router, type Request, type Response } from 'express'
import { sendSuccess } from '../lib/response.js'
import { requireAuth, requireBusiness } from '../middleware/auth.js'
import { validateQuery } from '../middleware/validate.js'
import { listPaymentPromises } from '../services/payment-promise.service.js'
import { paginationSchema } from '../validators/common.js'

export const paymentPromiseRouter = Router()

paymentPromiseRouter.use(requireAuth, requireBusiness)

paymentPromiseRouter.get('/', validateQuery(paginationSchema), async (req: Request, res: Response) => {
  const { page, limit } = req.queryData as { page: number; limit: number }
  const result = await listPaymentPromises(req.business!.id, page, limit)
  sendSuccess(res, 200, 'Payment promises retrieved successfully', result)
})
