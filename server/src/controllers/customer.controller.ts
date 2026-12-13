import type { Request, Response } from 'express'
import { sendSuccess } from '../lib/response.js'
import {
  createCustomer,
  deleteCustomer,
  getCustomer,
  listCustomers,
  updateCustomer,
} from '../services/customer.service.js'
import type { ListCustomerQuery } from '../validators/customer.js'

export async function createCustomerHandler(req: Request, res: Response): Promise<void> {
  const customer = await createCustomer(req.business!.id, req.body)
  sendSuccess(res, 201, 'Customer created successfully', customer)
}

export async function listCustomersHandler(req: Request, res: Response): Promise<void> {
  const result = await listCustomers(req.business!.id, req.queryData as ListCustomerQuery)
  sendSuccess(res, 200, 'Customers retrieved successfully', result)
}

export async function getCustomerHandler(req: Request, res: Response): Promise<void> {
  const customer = await getCustomer(req.business!.id, req.params.id as string)
  sendSuccess(res, 200, 'Customer retrieved successfully', customer)
}

export async function updateCustomerHandler(req: Request, res: Response): Promise<void> {
  const customer = await updateCustomer(req.business!.id, req.params.id as string, req.body)
  sendSuccess(res, 200, 'Customer updated successfully', customer)
}

export async function deleteCustomerHandler(req: Request, res: Response): Promise<void> {
  const deleted = await deleteCustomer(req.business!.id, req.params.id as string)
  sendSuccess(res, 200, 'Customer deleted successfully', deleted)
}
