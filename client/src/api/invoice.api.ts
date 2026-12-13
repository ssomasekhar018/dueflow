import { apiRequest, buildQueryString } from './client'
import type { Invoice, InvoiceStatus, ListResult } from '@/types/api'

export type ListInvoiceParams = {
  page?: number
  limit?: number
  search?: string
  status?: InvoiceStatus
  customerId?: string
  dueFrom?: string
  dueTo?: string
}

export type CreateInvoicePayload = {
  customerId: string
  invoiceNumber: string
  description?: string | null
  amount: string
  currency?: string
  issueDate: string
  dueDate: string
  paymentUrl?: string | null
}

export type UpdateInvoicePayload = Partial<CreateInvoicePayload>

export function listInvoices(params: ListInvoiceParams = {}): Promise<ListResult<Invoice>> {
  return apiRequest<ListResult<Invoice>>(`/api/invoices${buildQueryString(params)}`)
}

export function getInvoice(id: string): Promise<Invoice> {
  return apiRequest<Invoice>(`/api/invoices/${id}`)
}

export function createInvoice(payload: CreateInvoicePayload): Promise<Invoice> {
  return apiRequest<Invoice>('/api/invoices', { method: 'POST', body: payload })
}

export function updateInvoice(id: string, payload: UpdateInvoicePayload): Promise<Invoice> {
  return apiRequest<Invoice>(`/api/invoices/${id}`, { method: 'PUT', body: payload })
}

export function deleteInvoice(id: string): Promise<{ id: string }> {
  return apiRequest<{ id: string }>(`/api/invoices/${id}`, { method: 'DELETE' })
}

export function updateInvoiceStatus(id: string, status: InvoiceStatus): Promise<Invoice> {
  return apiRequest<Invoice>(`/api/invoices/${id}/status`, {
    method: 'PATCH',
    body: { status },
  })
}
