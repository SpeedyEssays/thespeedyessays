import {
  deleteCookie,
  getCookies,
  setCookie,
  setResponseHeader,
} from '@tanstack/react-start/server'
import { getUser as getNetlifyUser } from '@netlify/identity'
import { createServerClient } from '@supabase/ssr'
import { supabaseConfig, useSupabase, writersWaveDeployment } from './supabase-config'
import { supportNameInput } from './support-name'
import type { PortalSessionProblem } from './portal-access'
import { writerStatusForSession } from './writer-verification.server'
import type { WriterStatus } from './writers'

export const supportChatCookie = 'se_support'

export type SessionUser = {
  id: string
  name: string | null
  email: string
  isAdmin: boolean
  isWriter?: boolean
  writerStatus?: WriterStatus
  canManageStaff: boolean
  supportName: string | null
}

type PortalSession = { user: SessionUser | null; problem?: PortalSessionProblem }

export async function readPortalSession(): Promise<PortalSession> {
  setResponseHeader('Cache-Control', 'private, no-store')
  if (!useSupabase) {
    const user = await getNetlifyUser()
    if (!user) return { user: null }
    const isAdmin = !!user.roles?.includes('admin')
    const supportName = supportNameInput.safeParse(
      user.name?.trim().split(/\s+/, 1)[0],
    )
    return { user: {
      id: user.id,
      name: user.name ?? null,
      email: user.email ?? '',
      isAdmin,
      canManageStaff: false,
      supportName: isAdmin && supportName.success ? supportName.data : null,
    } }
  }

  const hadSession = supabaseSessionCookies().some((name) => !name.endsWith('-code-verifier'))
  const client = supabaseServerClient()
  const { data, error } = await client.auth.getUser()
  if (error?.code === 'user_banned' || data.user?.app_metadata.staff_portal_blocked === true) {
    if (writersWaveDeployment) await signOutBrowserSession('global', client).catch(() => {})
    return { user: null, problem: 'blocked' }
  }
  if (error || !data.user?.email || !data.user.email_confirmed_at) {
    const expired = hadSession && (!error || error.name === 'AuthSessionMissingError' ||
      ['session_not_found', 'refresh_token_not_found', 'refresh_token_already_used', 'bad_jwt'].includes(error.code ?? ''))
    return { user: null, problem: expired ? 'expired' : undefined }
  }

  const { id, email, user_metadata, app_metadata } = data.user
  const roles = Array.isArray(app_metadata.roles) ? app_metadata.roles : []
  const isAdmin = roles.includes('admin')
  const isWriter = roles.includes('writer')
  if (writersWaveDeployment && (!isWriter || isAdmin)) return { user: null }
  const writerStatus = isWriter && !isAdmin ? await writerStatusForSession(id) : undefined
  if (writerStatus === 'blocked') {
    await signOutBrowserSession('global', client).catch(() => {})
    return { user: null, problem: 'blocked' }
  }
  const supportName = supportNameInput.safeParse(app_metadata.support_name)
  return { user: {
    id,
    email,
    name:
      typeof user_metadata.full_name === 'string'
        ? user_metadata.full_name
        : null,
    isAdmin,
    isWriter,
    ...(writerStatus ? { writerStatus } : {}),
    canManageStaff: isAdmin && roles.includes('staff_manager'),
    supportName: isAdmin && supportName.success ? supportName.data : null,
  } }
}

export async function readSessionUser(): Promise<SessionUser | null> {
  return (await readPortalSession()).user
}

export function supabaseServerClient() {
  const { url, key } = supabaseConfig()
  return createServerClient(url, key, {
    cookies: {
      getAll: () =>
        Object.entries(getCookies()).map(([name, value]) => ({ name, value })),
      setAll: (cookies) =>
        cookies.forEach(({ name, value, options }) =>
          setCookie(name, value, { ...options, secure: true }),
        ),
    },
  })
}

function supabaseSessionCookies() {
  const { url } = supabaseConfig()
  const cookie = `sb-${new URL(url).hostname.split('.')[0]}-auth-token`
  return Object.keys(getCookies()).filter(
    (name) =>
      name === cookie ||
      name.startsWith(`${cookie}.`) ||
      name.startsWith(`${cookie}-`),
  )
}

export async function signOutBrowserSession(
  scope: 'local' | 'global' = 'local',
  client?: ReturnType<typeof supabaseServerClient>,
) {
  const authCookies = supabaseSessionCookies()
  try {
    if (authCookies.length)
      await (client ?? supabaseServerClient()).auth.signOut({ scope })
  } finally {
    for (const name of [...authCookies, supportChatCookie]) {
      deleteCookie(name, { path: '/', secure: true, sameSite: 'lax' })
    }
  }
}

export async function signOutRequest(request: Request) {
  const headers = { 'Cache-Control': 'private, no-store' }
  if (!useSupabase) return new Response(null, { status: 404, headers })
  const origin = request.headers.get('origin')
  // Older writer tabs use no-referrer, which suppresses Origin on form posts.
  const sameOriginWriterForm =
    writersWaveDeployment &&
    (origin === null || origin === 'null') &&
    request.headers.get('sec-fetch-site') === 'same-origin'
  if (origin !== new URL(request.url).origin && !sameOriginWriterForm) {
    return new Response(null, { status: 403, headers })
  }
  try {
    await signOutBrowserSession()
  } catch {
    // The browser cookies are cleared even if the upstream revoke fails.
  }
  return new Response(null, {
    status: 303,
    headers: { ...headers, Location: writersWaveDeployment ? '/account?notice=expired' : '/' },
  })
}
