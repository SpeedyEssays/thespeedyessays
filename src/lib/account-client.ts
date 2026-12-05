import * as netlify from '@netlify/identity'
import { supabaseConfig, useSupabase } from './supabase-config'
import * as supabase from './supabase-account'

export { readSupabaseAccountLink, resendSignupConfirmation, type AccountEmailLinkType } from './supabase-account'

export async function isGoogleSignInEnabled(signal?: AbortSignal) {
  if (!useSupabase) return false
  try {
    const { url, key } = supabaseConfig()
    const response = await fetch(new URL('/auth/v1/settings', url), {
      headers: { apikey: key },
      cache: 'no-store',
      signal,
    })
    if (!response.ok) return false
    const settings = await response.json()
    return settings?.external?.google === true
  } catch {
    return false
  }
}

export async function signInWithGoogle(next: string) {
  const redirect = new URL('/account', window.location.origin)
  redirect.searchParams.set('google', 'true')
  if (next !== '/dashboard') redirect.searchParams.set('next', next)

  const { error } = await supabase.auth().signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: redirect.href,
      queryParams: { prompt: 'select_account' },
    },
  })
  if (error) throw error
}

export async function login(email: string, password: string) {
  return useSupabase ? supabase.login(email, password) : netlify.login(email, password)
}

export async function signup(
  email: string,
  password: string,
  data: { full_name: string; speedy_referral?: string; registration_portal?: 'writerswave' },
) {
  return useSupabase ? supabase.signup(email, password, data) : netlify.signup(email, password, data)
}

export async function requestPasswordRecovery(email: string) {
  return useSupabase ? supabase.requestPasswordRecovery(email) : netlify.requestPasswordRecovery(email)
}

export async function recoverPassword(token: string, password: string, recoveryUserId?: string) {
  if (useSupabase) return supabase.recoverPassword(password, recoveryUserId)
  await netlify.recoverPassword(token, password)
  return false
}

export async function logout() {
  return useSupabase ? supabase.logout() : netlify.logout()
}

export async function refreshBrowserSession() {
  return useSupabase ? supabase.refreshBrowserSession() : netlify.getUser()
}

export const { acceptInvite, handleAuthCallback } = netlify
