import { apiRequest, buildQueryString } from './client'
import type {
  ListResult,
  PaymentPromiseItem,
  PublicDispute,
  PublicInvoice,
  PublicPaymentPromise,
} from '@/types/api'

export function getPublicInvoice(token: string): Promise<PublicInvoice> {
  return apiRequest<PublicInvoice>(`/api/public/invoices/${encodeURIComponent(token)}`, {
    auth: false,
  })
}

export function submitPaymentPromise(
  token: string,
  payload: { promisedDate: string; customerNote?: string },
): Promise<PublicPaymentPromise> {
  return apiRequest<PublicPaymentPromise>(
    `/api/public/invoices/${encodeURIComponent(token)}/payment-promise`,
    {
      method: 'POST',
      body: payload,
      auth: false,
    },
  )
}

export function submitInvoiceDispute(
  token: string,
  payload: { reason: string; description?: string },
): Promise<PublicDispute> {
  return apiRequest<PublicDispute>(
    `/api/public/invoices/${encodeURIComponent(token)}/dispute`,
    {
      method: 'POST',
      body: payload,
      auth: false,
    },
  )
}

export function listPaymentPromises(params: { page?: number; limit?: number } = {}): Promise<
  ListResult<PaymentPromiseItem>
> {
  return apiRequest<ListResult<PaymentPromiseItem>>(
    `/api/payment-promises${buildQueryString(params)}`,
  )
}
