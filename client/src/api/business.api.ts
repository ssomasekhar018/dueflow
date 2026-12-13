import { apiRequest } from './client'
import type { Business } from '@/types/api'

export type CreateBusinessPayload = {
  businessName: string
  email: string
  phone?: string | null
  address?: string | null
  logoUrl?: string | null
  currency?: string
  timezone?: string
  fullName?: string
}

export type UpdateBusinessPayload = Partial<CreateBusinessPayload>

export function getMyBusiness(): Promise<Business> {
  return apiRequest<Business>('/api/businesses/me')
}

export function createBusiness(payload: CreateBusinessPayload): Promise<Business> {
  return apiRequest<Business>('/api/businesses', {
    method: 'POST',
    body: payload,
  })
}

export function updateMyBusiness(payload: UpdateBusinessPayload): Promise<Business> {
  return apiRequest<Business>('/api/businesses/me', {
    method: 'PUT',
    body: payload,
  })
}
