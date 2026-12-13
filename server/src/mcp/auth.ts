import type { Request } from 'express'
import { createHash, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { env } from '../config/env.js'
import { verifyAccessToken } from '../config/supabase.js'
import { AppError } from '../lib/errors.js'
import { extractBearerToken } from '../middleware/auth.js'
import { findBusinessById, findBusinessByOwner } from '../services/business.service.js'

export type McpBusiness = {
  id: string
  currency: string
}

const uuidSchema = z.string().uuid()

function isConfiguredSecret(value: string | undefined, placeholder: string): value is string {
  return typeof value === 'string' && value.trim() !== '' && value.trim() !== placeholder
}

function secureEquals(provided: string, expected: string): boolean {
  const a = createHash('sha256').update(provided, 'utf8').digest()
  const b = createHash('sha256').update(expected, 'utf8').digest()
  return timingSafeEqual(a, b)
}

async function resolveApiKeyBusiness(): Promise<McpBusiness> {
  const businessId = process.env.DUEFLOW_MCP_BUSINESS_ID?.trim() || env.mcpBusinessId
  if (!isConfiguredSecret(businessId, 'your-business-uuid') || !uuidSchema.safeParse(businessId).success) {
    throw new AppError(
      403,
      'Configure DUEFLOW_MCP_BUSINESS_ID before using MCP API-key authentication.',
      'BUSINESS_REQUIRED',
    )
  }

  const business = await findBusinessById(businessId)
  if (!business) {
    throw new AppError(
      403,
      'Configured MCP business was not found.',
      'BUSINESS_REQUIRED',
    )
  }

  return { id: business.id, currency: business.currency }
}

/**
 * Authenticates an MCP request via dedicated `DUEFLOW_MCP_API_KEY` or Supabase JWT
 * and returns the scoped business context.
 */
export async function resolveMcpBusiness(req: Request): Promise<McpBusiness> {
  const token = extractBearerToken(req)
  const configuredApiKey = process.env.DUEFLOW_MCP_API_KEY?.trim() || env.mcpApiKey

  if (isConfiguredSecret(configuredApiKey, 'your-mcp-api-key') && secureEquals(token, configuredApiKey)) {
    return resolveApiKeyBusiness()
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
