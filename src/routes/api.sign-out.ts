import { createFileRoute } from '@tanstack/react-router'
import { signOutRequest } from '@/lib/session.server'

export const Route = createFileRoute('/api/sign-out')({
  server: {
    handlers: {
      POST: ({ request }) => signOutRequest(request),
    },
  },
})
