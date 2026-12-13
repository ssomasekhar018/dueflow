import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { signOutSession } from '@/api/auth.api'
import { getMyBusiness } from '@/api/business.api'
import { ApiError } from '@/api/client'
import { isSupabaseConfigured, supabase, supabaseConfigError } from '@/lib/supabase'
import type { Business } from '@/types/api'

type AuthContextValue = {
  user: User | null
  session: Session | null
  business: Business | null
  loading: boolean
  businessLoading: boolean
  businessError: string | null
  isConfigured: boolean
  configError: string | null
  refreshBusiness: () => Promise<void>
  signOut: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [user, setUser] = useState<User | null>(null)
  const [business, setBusiness] = useState<Business | null>(null)
  const [loading, setLoading] = useState<boolean>(isSupabaseConfigured)
  const [businessLoading, setBusinessLoading] = useState<boolean>(false)
  const [businessError, setBusinessError] = useState<string | null>(null)

  const refreshBusiness = useCallback(async () => {
    if (!session?.access_token) {
      setBusiness(null)
      setBusinessError(null)
      return
    }
    setBusinessLoading(true)
    setBusinessError(null)
    try {
      const data = await getMyBusiness()
      setBusiness(data)
    } catch (error) {
      if (error instanceof ApiError && (error.statusCode === 404 || error.code === 'BUSINESS_REQUIRED')) {
        setBusiness(null)
      } else {
        setBusinessError(error instanceof Error ? error.message : 'Unable to load business profile.')
      }
    } finally {
      setBusinessLoading(false)
    }
  }, [session?.access_token])

  useEffect(() => {
    if (!supabase) {
      setLoading(false)
      return
    }

    let mounted = true
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return
      setSession(data.session)
      setUser(data.session?.user ?? null)
      setLoading(false)
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      setUser(nextSession?.user ?? null)
      if (!nextSession) {
        setBusiness(null)
        setBusinessError(null)
      }
    })

    return () => {
      mounted = false
      listener.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (session?.access_token) {
      void refreshBusiness()
    }
  }, [session?.access_token, refreshBusiness])

  const signOut = useCallback(async () => {
    await signOutSession()
    setSession(null)
    setUser(null)
    setBusiness(null)
    setBusinessError(null)
  }, [])

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        business,
        loading,
        businessLoading,
        businessError,
        isConfigured: isSupabaseConfigured,
        configError: supabaseConfigError,
        refreshBusiness,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  )
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext)
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider')
  }
  return ctx
}
