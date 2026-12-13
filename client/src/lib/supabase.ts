import { createClient, type SupabaseClient } from '@supabase/supabase-js'

const rawUrl = import.meta.env.VITE_SUPABASE_URL?.trim() ?? ''
const rawAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() ?? ''

function isPlaceholder(value: string): boolean {
  return (
    value === '' ||
    value.includes('[project-ref]') ||
    value.includes('your-anon-key')
  )
}

export const isSupabaseConfigured =
  !isPlaceholder(rawUrl) && !isPlaceholder(rawAnonKey)

export const supabaseConfigError = isSupabaseConfigured
  ? null
  : 'Supabase Auth is not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in client/.env to enable sign in and sign up.'

export const supabase: SupabaseClient | null = isSupabaseConfigured
  ? createClient(rawUrl, rawAnonKey, {
      auth: {
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: true,
      },
    })
  : null
