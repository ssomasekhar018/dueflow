import { apiRequest, buildQueryString } from './client'
import type { ListResult, Payment } from '@/types/api'

export type ListPaymentParams = {
  page?: number
  limit?: number
  invoiceId?: string
}

export type CreatePaymentPayload = {
  invoiceId: string
  amount: string
  paymentMethod: string
  transactionReference?: string
  paymentDate?: string
}

export function listPayments(params: ListPaymentParams = {}): Promise<ListResult<Payment>> {
  return apiRequest<ListResult<Payment>>(`/api/payments${buildQueryString(params)}`)
}

export function recordPayment(payload: CreatePaymentPayload): Promise<Payment> {
  return apiRequest<Payment>('/api/payments', { method: 'POST', body: payload })
}
