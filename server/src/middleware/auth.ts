import type { NextFunction, Request, Response } from 'express'
import { verifyAccessToken } from '../config/supabase.js'
import { AppError } from '../lib/errors.js'
import { findBusinessByOwner } from '../services/business.service.js'

/**
 * Extracts a Bearer token from the Authorization header.
 */
export function extractBearerToken(req: Request): string {
  const header = req.header('authorization')
  if (!header?.startsWith('Bearer ')) {
    throw new AppError(401, 'Authentication required.', 'UNAUTHENTICATED')
  }

  const token = header.slice('Bearer '.length).trim()
  if (token === '') {
    throw new AppError(401, 'Authentication required.', 'UNAUTHENTICATED')
  }

  return token
}

/**
 * Verifies the Supabase JWT and attaches `req.auth`.
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const token = extractBearerToken(req)
    req.auth = await verifyAccessToken(token)
    next()
  } catch (error) {
    next(error)
  }
}

/**
 * Resolves the authenticated user's business from `req.auth.userId` and attaches `req.business`.
 * Never trusts client-supplied business identifiers.
 */
export async function requireBusiness(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    if (!req.auth) {
      throw new AppError(401, 'Authentication required.', 'UNAUTHENTICATED')
    }

    const business = await findBusinessByOwner(req.auth.userId)
    if (!business) {
      throw new AppError(403, 'Create a business before using this resource.', 'BUSINESS_REQUIRED')
    }

    req.business = business
    next()
  } catch (error) {
    next(error)
  }
}
