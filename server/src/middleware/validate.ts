import type { NextFunction, Request, RequestHandler, Response } from 'express'
import type { ZodTypeAny } from 'zod'
import { AppError } from '../lib/errors.js'

function validationError(issues: { path: (string | number)[]; message: string }[]): AppError {
  const first = issues[0]?.message ?? 'Invalid request data.'
  return new AppError(
    400,
    first,
    'VALIDATION_ERROR',
    issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    })),
  )
}

/**
 * Validates `req.body` against a Zod schema and replaces it with the parsed value.
 */
export function validateBody(schema: ZodTypeAny): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.body)
    if (!parsed.success) {
      next(validationError(parsed.error.issues))
      return
    }
    req.body = parsed.data
    next()
  }
}

/**
 * Validates `req.query` against a Zod schema and stores the parsed value on `req.queryData`.
 */
export function validateQuery(schema: ZodTypeAny): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.query)
    if (!parsed.success) {
      next(validationError(parsed.error.issues))
      return
    }
    req.queryData = parsed.data
    next()
  }
}

/**
 * Validates `req.params` against a Zod schema.
 */
export function validateParams(schema: ZodTypeAny): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    const parsed = schema.safeParse(req.params)
    if (!parsed.success) {
      next(validationError(parsed.error.issues))
      return
    }
    req.params = parsed.data as Request['params']
    next()
  }
}
