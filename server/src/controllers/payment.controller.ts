import type { Request, Response } from 'express'
import { sendSuccess } from '../lib/response.js'
import { listPayments, recordPayment } from '../services/payment.service.js'
import type { ListPaymentQuery } from '../validators/payment.js'

export async function createPaymentHandler(req: Request, res: Response): Promise<void> {
  const payment = await recordPayment(req.business!.id, req.body)
  sendSuccess(res, 201, 'Payment recorded successfully', payment)
}

export async function listPaymentsHandler(req: Request, res: Response): Promise<void> {
  const result = await listPayments(req.business!.id, req.queryData as ListPaymentQuery)
  sendSuccess(res, 200, 'Payments retrieved successfully', result)
}
