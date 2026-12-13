import { Router } from 'express'
import {
  createCustomerHandler,
  deleteCustomerHandler,
  getCustomerHandler,
  listCustomersHandler,
  updateCustomerHandler,
} from '../controllers/customer.controller.js'
import { requireAuth, requireBusiness } from '../middleware/auth.js'
import { validateBody, validateParams, validateQuery } from '../middleware/validate.js'
import { idParamSchema } from '../validators/common.js'
import {
  createCustomerSchema,
  listCustomerSchema,
  updateCustomerSchema,
} from '../validators/customer.js'

export const customerRouter = Router()

customerRouter.use(requireAuth, requireBusiness)

customerRouter.post('/', validateBody(createCustomerSchema), createCustomerHandler)
customerRouter.get('/', validateQuery(listCustomerSchema), listCustomersHandler)
customerRouter.get('/:id', validateParams(idParamSchema), getCustomerHandler)
customerRouter.put(
  '/:id',
  validateParams(idParamSchema),
  validateBody(updateCustomerSchema),
  updateCustomerHandler,
)
customerRouter.delete('/:id', validateParams(idParamSchema), deleteCustomerHandler)
