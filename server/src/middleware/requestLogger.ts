import type { RequestHandler } from 'express'
import { env } from '../config/env.js'

export const requestLogger: RequestHandler = (req, res, next) => {
  const startedAt = Date.now()

  res.on('finish', () => {
    const durationMs = Date.now() - startedAt
    const path = req.originalUrl.split('?')[0]
    if (env.nodeEnv === 'production') {
      console.log(
        JSON.stringify({
          event: 'http_request',
          method: req.method,
          path,
          statusCode: res.statusCode,
          durationMs,
          timestamp: new Date().toISOString(),
        }),
      )
      return
    }
    console.log(`${req.method} ${req.originalUrl} ${res.statusCode} ${durationMs}ms`)
  })

  next()
}
