import type { Request, Response } from 'express'
import { sendSuccess } from '../lib/response.js'
import {
  createInvoice,
  deleteInvoice,
  getInvoice,
  listInvoices,
  updateInvoice,
  updateInvoiceStatus,
} from '../services/invoice.service.js'
import type { ListInvoiceQuery } from '../validators/invoice.js'

export async function createInvoiceHandler(req: Request, res: Response): Promise<void> {
  const invoice = await createInvoice(
    { id: req.business!.id, currency: req.business!.currency },
    req.body,
  )
  sendSuccess(res, 201, 'Invoice created successfully', invoice)
}

export async function listInvoicesHandler(req: Request, res: Response): Promise<void> {
  const result = await listInvoices(req.business!.id, req.queryData as ListInvoiceQuery)
  sendSuccess(res, 200, 'Invoices retrieved successfully', result)
}

export async function getInvoiceHandler(req: Request, res: Response): Promise<void> {
  const invoice = await getInvoice(req.business!.id, req.params.id as string)
  sendSuccess(res, 200, 'Invoice retrieved successfully', invoice)
}

export async function updateInvoiceHandler(req: Request, res: Response): Promise<void> {
  const invoice = await updateInvoice(req.business!.id, req.params.id as string, req.body)
  sendSuccess(res, 200, 'Invoice updated successfully', invoice)
}

export async function deleteInvoiceHandler(req: Request, res: Response): Promise<void> {
  const deleted = await deleteInvoice(req.business!.id, req.params.id as string)
  sendSuccess(res, 200, 'Invoice deleted successfully', deleted)
}

export async function updateInvoiceStatusHandler(req: Request, res: Response): Promise<void> {
  const invoice = await updateInvoiceStatus(req.business!.id, req.params.id as string, req.body)
  sendSuccess(res, 200, 'Invoice status updated successfully', invoice)
}
