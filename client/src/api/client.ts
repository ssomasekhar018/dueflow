import { supabase } from '@/lib/supabase'
import type { ApiErrorBody, ApiSuccess } from '@/types/api'

export class ApiError extends Error {
  readonly statusCode: number
  readonly code: string
  readonly details?: unknown

  constructor(statusCode: number, message: string, code: string, details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.statusCode = statusCode
    this.code = code
    this.details = details
  }
}

export function getApiBaseUrl(): string {
  const configured = import.meta.env.VITE_API_URL
  if (typeof configured === 'string' && configured.trim() !== '') {
    return configured.trim().replace(/\/$/, '')
  }
  if (import.meta.env.PROD) {
    throw new ApiError(
      0,
      'VITE_API_URL is not configured for this production deployment.',
      'API_NOT_CONFIGURED',
    )
  }
  return 'http://localhost:4000'
}

export function buildQueryString(params: Record<string, string | number | undefined>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && String(value).trim() !== '') {
      search.set(key, String(value))
    }
  }
  const qs = search.toString()
  return qs ? `?${qs}` : ''
}

async function getAccessToken(): Promise<string | null> {
  if (!supabase) {
    return null
  }
  const { data } = await supabase.auth.getSession()
  return data.session?.access_token ?? null
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'
  body?: unknown
  auth?: boolean
}

export async function apiRequest<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', body, auth = true } = options
  const headers: Record<string, string> = {}

  if (body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }

  if (auth) {
    const token = await getAccessToken()
    if (token) {
      headers.Authorization = `Bearer ${token}`
    }
  }

  let response: Response
  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
  } catch {
    throw new ApiError(
      0,
      'Unable to reach the DueFlow API server. Check that the backend is running.',
      'NETWORK_ERROR',
    )
  }

  let payload: ApiSuccess<T> | ApiErrorBody | null = null
  try {
    payload = (await response.json()) as ApiSuccess<T> | ApiErrorBody
  } catch {
    payload = null
  }

  if (!response.ok || !payload || !payload.success) {
    const errBody = payload && !payload.success ? payload : null
    throw new ApiError(
      response.status,
      errBody?.message ?? `Request failed (${response.status})`,
      errBody?.error?.code ?? 'REQUEST_FAILED',
      errBody?.error?.details,
    )
  }

  return payload.data
}
