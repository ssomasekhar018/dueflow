import { supabase, supabaseConfigError } from '@/lib/supabase'

export async function signInWithEmail(email: string, password: string) {
  if (!supabase) {
    throw new Error(supabaseConfigError ?? 'Supabase Auth is not configured.')
  }
  const { data, error } = await supabase.auth.signInWithPassword({ email, password })
  if (error) {
    throw error
  }
  return data
}

export async function signUpWithEmail(email: string, password: string, fullName: string) {
  if (!supabase) {
    throw new Error(supabaseConfigError ?? 'Supabase Auth is not configured.')
  }
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      data: {
        full_name: fullName,
      },
    },
  })
  if (error) {
    throw error
  }
  return data
}

export async function signOutSession() {
  if (!supabase) {
    return
  }
  const { error } = await supabase.auth.signOut()
  if (error) {
    throw error
  }
}
