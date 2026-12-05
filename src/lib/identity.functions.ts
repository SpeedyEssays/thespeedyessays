import { createMiddleware, createServerFn } from '@tanstack/react-start'
import { readPortalSession, readSessionUser, type SessionUser } from './session.server'
import { customerAccountOnly, sessionProblemText, staffAccountOnly, writerAccountOnly, writerVerificationRequired } from './portal-access'

export type { SessionUser } from './session.server'

export const getServerUser = createServerFn({ method: 'GET' }).handler(() => readSessionUser())
export const getPortalSession = createServerFn({ method: 'GET' }).handler(() => readPortalSession())

async function requireActiveSession(allowRestrictedWriter = false) {
  const { user, problem } = await readPortalSession()
  if (!user) throw new Error(sessionProblemText(problem ?? 'expired'))
  if (!allowRestrictedWriter && user.writerStatus === 'restricted')
    throw new Error(writerVerificationRequired)
  return user
}

export const requirePortalSession = createMiddleware({ type: 'function' }).server(async ({ next }) => {
  const user = await requireActiveSession(true)
  return next({ context: { user } })
})

export const requireUser = createMiddleware({ type: 'function' }).server(async ({ next }) => {
  const user = await requireActiveSession()
  return next({ context: { user } })
})

export const requireCustomer = createMiddleware({ type: 'function' })
  .middleware([requireUser])
  .server(({ context, next }) => {
    if (context.user.isAdmin) throw new Error(staffAccountOnly)
    if (context.user.isWriter) throw new Error(writerAccountOnly)
    return next()
  })

export const requireAdmin = createMiddleware({ type: 'function' }).server(async ({ next }) => {
  const user = await requireActiveSession()
  if (user.isWriter) throw new Error(writerAccountOnly)
  if (!user.isAdmin) throw new Error(customerAccountOnly)
  return next({ context: { user } })
})

function verifyWriterRole(user: SessionUser) {
  if (!user.isWriter || user.isAdmin) throw new Error('Sign in with a WritersWave account.')
}

export const requireWriterAccount = createMiddleware({ type: 'function' })
  .middleware([requirePortalSession])
  .server(({ context, next }) => {
    verifyWriterRole(context.user)
    return next()
  })

export const requireWriter = createMiddleware({ type: 'function' })
  .middleware([requireUser])
  .server(({ context, next }) => {
    verifyWriterRole(context.user)
    return next()
  })

export const requireStaffManager = createMiddleware({ type: 'function' }).server(async ({ next }) => {
  const user = await requireActiveSession()
  if (!user.canManageStaff) throw new Error('Only the site owner can manage staff access.')
  return next({ context: { user } })
})
