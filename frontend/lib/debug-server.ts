'use client'

import { signOut } from 'next-auth/react'
import { setClientToken } from '@/lib/sdk'

export interface DebugServer {
  label: string
  apiUrl: string
  domain: string
}

const LS_API_URL = 'built_debug_api_url'
const LS_DOMAIN = 'built_debug_domain'

export function getDebugServers(): DebugServer[] {
  if (process.env.NODE_ENV !== 'development') return []
  const raw = process.env.NEXT_PUBLIC_DEBUG_SERVERS
  if (!raw) return []
  try {
    return JSON.parse(raw) as DebugServer[]
  } catch {
    return []
  }
}

export function getDebugApiUrl(): string | null {
  if (process.env.NODE_ENV !== 'development') return null
  if (typeof window === 'undefined') return null
  return localStorage.getItem(LS_API_URL)
}

export function getDebugDomain(): string | null {
  if (process.env.NODE_ENV !== 'development') return null
  if (typeof window === 'undefined') return null
  return localStorage.getItem(LS_DOMAIN)
}

export async function switchToServer(server: DebugServer): Promise<void> {
  localStorage.setItem(LS_API_URL, server.apiUrl)
  localStorage.setItem(LS_DOMAIN, server.domain)

  // Drop the cached SDK token so no further requests fire with the old
  // instance's JWT before the page reloads.
  setClientToken(undefined)

  // Clear the NextAuth session — its builtToken is signed by the old
  // instance and would 401 against the new one.
  await signOut({ redirect: false })

  // Clear client-accessible auth cookies — HttpOnly ones (built_session,
  // next-auth.session-token) will be invalid on the new backend anyway.
  const cookiesToClear = [
    'next-auth.csrf-token',
    'next-auth.callback-url',
    '__Secure-next-auth.session-token',
    '__Host-next-auth.csrf-token',
  ]
  const past = 'expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/'
  cookiesToClear.forEach(name => {
    document.cookie = `${name}=; ${past}`
  })

  // Hard reload so resolveBaseUrl() picks up the new localStorage value and
  // every TanStack Query refetches against the new API. `location.href = '/'`
  // when already on `/` is a no-op — Next.js does not navigate to the same
  // URL — so the page kept rendering against the previous instance's cached
  // data. A cache-busting query string guarantees a fresh navigation that
  // re-runs SSR (and discards the in-memory React Query cache).
  window.location.assign(`/?_=${Date.now()}`)
}
