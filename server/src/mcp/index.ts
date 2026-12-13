import { Router } from 'express'
import { rateLimit } from 'express-rate-limit'
import { isAppError } from '../lib/errors.js'
import { resolveMcpBusiness } from './auth.js'
import { handleMcpRequest } from './transport.js'

const mcpRateLimit = rateLimit({
  windowMs: 60_000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    message: 'Too many requests.',
    error: { code: 'RATE_LIMITED' },
  },
})

export const mcpRouter = Router()

mcpRouter.use(mcpRateLimit)

mcpRouter.all('/', async (req, res, next) => {
  try {
    const business = await resolveMcpBusiness(req)
    await handleMcpRequest(req, res, business)
  } catch (error) {
    if (res.headersSent) {
      next(error)
      return
    }

    if (!isAppError(error)) {
      console.error('MCP request failed', error instanceof Error ? error.name : 'UnknownError')
    }

    const statusCode = isAppError(error) ? error.statusCode : 500
    const message = isAppError(error) ? error.message : 'Internal server error'
    const code = isAppError(error) ? error.code : 'INTERNAL_ERROR'
    res.status(statusCode).json({
      success: false,
      message,
      error: { code },
    })
  }
})
