import dotenv from 'dotenv'

dotenv.config()

function optional(name: string): string | undefined {
  const value = process.env[name]
  if (value === undefined || value.trim() === '') {
    return undefined
  }
  return value.trim()
}

function portFromEnv(): number {
  const raw = process.env.PORT
  if (raw === undefined || raw.trim() === '') {
    return 4000
  }

  const port = Number(raw)
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT must be an integer between 1 and 65535')
  }

  return port
}

function parseOrigins(): string[] {
  const raw = optional('CLIENT_URL') ?? optional('CLIENT_ORIGIN') ?? 'http://localhost:5173'
  return raw
    .split(',')
    .map((origin) => origin.trim().replace(/\/$/, ''))
    .filter(Boolean)
}

const clientOrigins = parseOrigins()

export const env = {
  port: portFromEnv(),
  nodeEnv: process.env.NODE_ENV ?? 'development',
  databaseUrl: optional('DATABASE_URL'),
  directUrl: optional('DIRECT_URL'),
  supabaseUrl: optional('SUPABASE_URL'),
  supabaseAnonKey: optional('SUPABASE_ANON_KEY'),
  supabaseServiceRoleKey: optional('SUPABASE_SERVICE_ROLE_KEY'),
  clientOrigin: clientOrigins[0] ?? 'http://localhost:5173',
  clientOrigins,
  publicAppUrl: (optional('PUBLIC_APP_URL') ?? clientOrigins[0] ?? 'http://localhost:5173').replace(/\/$/, ''),
  resendApiKey: optional('RESEND_API_KEY'),
  resendFromEmail: optional('RESEND_FROM_EMAIL'),
  mcpApiKey: optional('DUEFLOW_MCP_API_KEY'),
  mcpBusinessId: optional('DUEFLOW_MCP_BUSINESS_ID'),
  reminderPollIntervalMs: Number(process.env.REMINDER_POLL_INTERVAL_MS ?? '60000'),
  reminderMaxRetries: Number(process.env.REMINDER_MAX_RETRIES ?? '3'),
}

/**
 * Validates required environment variables when running in production.
 */
export function validateProductionEnv(options: { requireResend?: boolean } = {}): void {
  if (env.nodeEnv !== 'production') {
    return
  }

  const missing: string[] = []
  if (!env.databaseUrl) missing.push('DATABASE_URL')
  if (!env.supabaseUrl || env.supabaseUrl.includes('[project-ref]')) missing.push('SUPABASE_URL')
  if (!env.supabaseServiceRoleKey && !env.supabaseAnonKey) {
    missing.push('SUPABASE_SERVICE_ROLE_KEY or SUPABASE_ANON_KEY')
  }
  if (options.requireResend) {
    if (!env.resendApiKey || env.resendApiKey.includes('re_your_api_key')) {
      missing.push('RESEND_API_KEY')
    }
    if (!env.resendFromEmail || env.resendFromEmail.includes('yourdomain.com')) {
      missing.push('RESEND_FROM_EMAIL')
    }
  }

  if (missing.length > 0) {
    throw new Error(`Missing required production environment variables: ${missing.join(', ')}`)
  }
}
