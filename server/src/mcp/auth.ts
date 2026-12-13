import type { Request } from 'express'
import { verifyAccessToken } from '../config/supabase.js'
import { AppError } from '../lib/errors.js'
import { findBusinessByOwner } from '../services/business.service.js'

export type McpBusiness = {
  id: string
  currency: string
}

export async function resolveMcpBusiness(req: Request): Promise<McpBusiness> {
  const header = req.header('authorization')
  if (!header?.startsWith('Bearer ')) {
    throw new AppError(401, 'Authentication required.', 'UNAUTHENTICATED')
  }

  const token = header.slice('Bearer '.length).trim()
  if (token === '') {
    throw new AppError(401, 'Authentication required.', 'UNAUTHENTICATED')
  }

  const auth = await verifyAccessToken(token)
  const business = await findBusinessByOwner(auth.userId)
  if (!business) {
    throw new AppError(
      403,
      'Create a business before using DueFlow from Claude.',
      'BUSINESS_REQUIRED',
    )
  }

  return { id: business.id, currency: business.currency }
}
