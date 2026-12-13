import cors from 'cors'
import express from 'express'
import { rateLimit } from 'express-rate-limit'
import helmet from 'helmet'
import { env } from './config/env.js'
import { errorHandler } from './middleware/errorHandler.js'
import { notFoundHandler } from './middleware/notFound.js'
import { requestLogger } from './middleware/requestLogger.js'
import { mcpRouter } from './mcp/index.js'
import { apiRouter } from './routes/index.js'

export const app = express()

app.set('trust proxy', 1)
app.use(helmet())
app.use(requestLogger)
app.use(express.json({ limit: '1mb' }))
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || env.clientOrigins.includes(origin)) {
        callback(null, true)
        return
      }
      callback(null, false)
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    credentials: true,
  }),
)

const apiRateLimit = rateLimit({
  windowMs: 60_000,
  limit: 120,
  standardHeaders: true,
  legacyHeaders: false,
  skip: (req) => req.path === '/health',
  message: {
    success: false,
    message: 'Too many requests. Please slow down.',
    error: { code: 'RATE_LIMITED' },
  },
})

app.use('/api', apiRateLimit, apiRouter)
app.use('/mcp', mcpRouter)
app.use(notFoundHandler)
app.use(errorHandler)
