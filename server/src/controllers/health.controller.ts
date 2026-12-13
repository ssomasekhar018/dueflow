import type { Request, Response } from 'express'
import type { HealthResponse } from '../types/health.js'

export function getHealth(_req: Request, res: Response<HealthResponse>): void {
  const body: HealthResponse = {
    success: true,
    message: 'DueFlow API is running',
    timestamp: new Date().toISOString(),
  }

  res.status(200).json(body)
}
