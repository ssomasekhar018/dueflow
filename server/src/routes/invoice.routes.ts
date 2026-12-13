import { Router } from 'express'
import {
  createInvoiceHandler,
  deleteInvoiceHandler,
  getInvoiceHandler,
  listInvoicesHandler,
  updateInvoiceHandler,
  updateInvoiceStatusHandler,
} from '../controllers/invoice.controller.js'
import { requireAuth, requireBusiness } from '../middleware/auth.js'
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js'
import { idParamSchema } from '../validators/common.js'
import {
  createInvoiceSchema,
  listInvoiceSchema,
  updateInvoiceSchema,
  updateInvoiceStatusSchema,
} from '../validators/invoice.js'

export const invoiceRouter = Router()

invoiceRouter.use(requireAuth, requireBusiness)

invoiceRouter.post('/', validateBody(createInvoiceSchema), createInvoiceHandler)
invoiceRouter.get('/', validateQuery(listInvoiceSchema), listInvoicesHandler)
invoiceRouter.get('/:id', validateParams(idParamSchema), getInvoiceHandler)
invoiceRouter.put(
  '/:id',
  validateParams(idParamSchema),
  validateBody(updateInvoiceSchema),
  updateInvoiceHandler,
)
invoiceRouter.delete('/:id', validateParams(idParamSchema), deleteInvoiceHandler)
invoiceRouter.patch(
  '/:id/status',
  validateParams(idParamSchema),
  validateBody(updateInvoiceStatusSchema),
  updateInvoiceStatusHandler,
)
