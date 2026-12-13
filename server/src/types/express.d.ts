import type { Business } from '@prisma/client'
import type { AuthContext } from './auth.js'

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext
      business?: Business
      queryData?: unknown
    }
  }
}

export {}
