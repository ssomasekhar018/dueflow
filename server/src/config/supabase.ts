import { createClient, type SupabaseClient, type User } from '@supabase/supabase-js'
import { env } from './env.js'
import { AppError } from '../lib/errors.js'
import type { AuthContext } from '../types/auth.js'

let client: SupabaseClient | undefined

function authKey(): string | undefined {
  return env.supabaseServiceRoleKey ?? env.supabaseAnonKey
}

export function getSupabaseAuthClient(): SupabaseClient {
  const key = authKey()
  if (!env.supabaseUrl || !key) {
    throw new AppError(503, 'Authentication is not configured.', 'AUTH_NOT_CONFIGURED')
  }

  if (!client) {
    client = createClient(env.supabaseUrl, key, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    })
  }

  return client
}

function fullNameFrom(user: User): string {
  const metadata = user.user_metadata
  if (metadata && typeof metadata === 'object') {
    const record = metadata as Record<string, unknown>
    for (const key of ['full_name', 'fullName', 'name']) {
      const value = record[key]
      if (typeof value === 'string' && value.trim() !== '') {
        return value.trim()
      }
    }
  }

  return user.email ?? 'Business owner'
}

export async function verifyAccessToken(token: string): Promise<AuthContext> {
  const supabase = getSupabaseAuthClient()

  try {
    const { data, error } = await supabase.auth.getUser(token)
    if (error || !data.user?.email) {
      throw new AppError(401, 'Invalid or expired token.', 'INVALID_TOKEN')
    }

    return {
      userId: data.user.id,
      email: data.user.email,
      fullName: fullNameFrom(data.user),
    }
  } catch (error) {
    if (error instanceof AppError) {
      throw error
    }
    throw new AppError(503, 'Authentication service is unavailable.', 'AUTH_UNAVAILABLE')
  }
}
