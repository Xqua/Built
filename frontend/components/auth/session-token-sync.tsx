// use client: subscribes to NextAuth session and syncs the SDK's
// client-side auth token. Mount once near the root of the app under
// the SessionProvider.
"use client"

import { useEffect } from 'react'
import { useSession } from 'next-auth/react'
import { setClientToken } from '@/lib/sdk'

/**
 * Keeps the SDK's client-side auth token in sync with the NextAuth session.
 * Every SDK call on the client transparently picks up the latest token
 * via `resolveAuthToken()` in `lib/sdk.ts` — call sites do not need to pass
 * the token explicitly.
 *
 * Renders nothing. Mount once inside `<SessionProvider>`.
 */
export function SessionTokenSync(): null {
  const { data: session } = useSession()
  useEffect(() => {
    setClientToken(session?.builtToken)
  }, [session?.builtToken])
  return null
}
