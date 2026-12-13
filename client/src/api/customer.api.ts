import { apiRequest, buildQueryString } from './client'
import type { Customer, ListResult } from '@/types/api'

export type ListCustomerParams = {
  page?: number
  limit?: number
  search?: string
}

export type CreateCustomerPayload = {
  name: string
  email?: string | null
  phone?: string | null
  companyName?: string | null
}

export type UpdateCustomerPayload = Partial<CreateCustomerPayload>

export function listCustomers(params: ListCustomerParams = {}): Promise<ListResult<Customer>> {
  return apiRequest<ListResult<Customer>>(`/api/customers${buildQueryString(params)}`)
}

export function getCustomer(id: string): Promise<Customer> {
  return apiRequest<Customer>(`/api/customers/${id}`)
}

export function createCustomer(payload: CreateCustomerPayload): Promise<Customer> {
  return apiRequest<Customer>('/api/customers', { method: 'POST', body: payload })
}

export function updateCustomer(id: string, payload: UpdateCustomerPayload): Promise<Customer> {
  return apiRequest<Customer>(`/api/customers/${id}`, { method: 'PUT', body: payload })
}

export function deleteCustomer(id: string): Promise<{ id: string }> {
  return apiRequest<{ id: string }>(`/api/customers/${id}`, { method: 'DELETE' })
}
