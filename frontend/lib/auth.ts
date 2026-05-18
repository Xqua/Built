// lib/auth.ts — session token management
// Cookie name: built_session
// Flags: HttpOnly, Secure (production), SameSite=Lax, Path=/
// Max-age: 7 days (matches JWT expiry)
//
// For GitHub OAuth users the token lives in the NextAuth JWT/session.
// For direct email/password flows (future) it lives in the built_session cookie.
//
// IMPORTANT: `getSessionToken` is server-only. Never import this file into a
// "use client" module — it imports next/headers which is Node-only.

import { cookies } from 'next/headers'
import { auth } from '@/auth'

export const COOKIE_NAME = 'built_session'

/**
 * Returns the Built API access token for the current request.
 *
 * Resolution order:
 *  1. NextAuth session (GitHub OAuth users — token stored in the JWT)
 *  2. built_session cookie (direct email/password flow — future)
 *
 * Call this in server components and server actions only.
 */
export async function getSessionToken(): Promise<string | undefined> {
  // NextAuth v5: `auth()` reads the session from the encrypted JWT cookie
  const session = await auth()
  // session.builtToken is added by the types/next-auth.d.ts augmentation
  if (session?.builtToken) return session.builtToken

  // Fallback: direct cookie written by a future email/password login flow
  const cookieStore = await cookies()
  return cookieStore.get(COOKIE_NAME)?.value
}

/**
 * Writes the Built API token to the built_session cookie.
 * Called from server actions after a successful email/password login.
 */
export async function setSessionToken(token: string): Promise<void> {
  const cookieStore = await cookies()
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 7, // 7 days
  })
}

/**
 * Clears the built_session cookie.
 * Called from a server action on sign-out (email/password flow).
 * GitHub OAuth sign-out is handled by NextAuth's signOut() action.
 */
export async function clearSessionToken(): Promise<void> {
  const cookieStore = await cookies()
  cookieStore.delete(COOKIE_NAME)
}
