import type { ErrorRequestHandler } from 'express'
import { isAppError } from '../lib/errors.js'
import type { ApiErrorBody } from '../types/api.js'

function statusCodeFrom(err: unknown): number {
  if (isAppError(err)) {
    return err.statusCode
  }
  if (typeof err === 'object' && err !== null && 'statusCode' in err) {
    const statusCode = err.statusCode
    if (typeof statusCode === 'number' && statusCode >= 400 && statusCode < 600) {
      return statusCode
    }
  }

  return 500
}

function codeFrom(err: unknown, statusCode: number): string {
  if (isAppError(err)) {
    return err.code
  }
  if (statusCode === 400) {
    return 'BAD_REQUEST'
  }
  return 'INTERNAL_ERROR'
}

function messageFrom(err: unknown, statusCode: number): string {
  if (statusCode >= 500) {
    return 'Internal server error'
  }

  if (err instanceof Error && err.message.trim() !== '') {
    return err.message
  }

  return 'Request failed'
}

export const errorHandler: ErrorRequestHandler = (err, req, res, next) => {
  if (res.headersSent) {
    next(err)
    return
  }

  const statusCode = statusCodeFrom(err)

  if (statusCode >= 500) {
    console.error(`${req.method} ${req.originalUrl}`, err)
  }

  const body: ApiErrorBody = {
    success: false,
    message: messageFrom(err, statusCode),
    error: {
      code: codeFrom(err, statusCode),
      ...(isAppError(err) && err.details !== undefined ? { details: err.details } : {}),
    },
  }

  res.status(statusCode).json(body)
}
