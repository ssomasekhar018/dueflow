import type { Response } from 'express'
import type { ApiSuccess } from '../types/api.js'

/**
 * Sends a standard JSON success response.
 */
export function sendSuccess<T>(res: Response, statusCode: number, message: string, data: T): void {
  const body: ApiSuccess<T> = {
    success: true,
    message,
    data,
  }
  res.status(statusCode).json(body)
}
