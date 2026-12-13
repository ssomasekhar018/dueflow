import type { Request, Response } from 'express'
import { sendSuccess } from '../lib/response.js'
import {
  getPublicInvoice,
  submitInvoiceDispute,
  submitPaymentPromise,
} from '../services/public-invoice.service.js'

export async function getPublicInvoiceHandler(req: Request, res: Response): Promise<void> {
  const invoice = await getPublicInvoice(req.params.token as string)
  sendSuccess(res, 200, 'Invoice retrieved successfully', invoice)
}

export async function createPaymentPromiseHandler(req: Request, res: Response): Promise<void> {
  const promise = await submitPaymentPromise(req.params.token as string, req.body)
  sendSuccess(res, 201, 'Payment promise recorded successfully', promise)
}

export async function createDisputeHandler(req: Request, res: Response): Promise<void> {
  const dispute = await submitInvoiceDispute(req.params.token as string, req.body)
  sendSuccess(res, 201, 'Dispute submitted successfully', dispute)
}
