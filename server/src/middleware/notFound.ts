import type { RequestHandler } from 'express'
import type { ErrorResponse } from '../types/health.js'

export const notFoundHandler: RequestHandler = (req, res) => {
  const body: ErrorResponse = {
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  }

  res.status(404).json(body)
}
