// NextAuth v5 (Auth.js) configuration — root auth.ts
// Exports: handlers (for route handler), auth (server-side session), signIn, signOut

import NextAuth from 'next-auth'
import GitHub from 'next-auth/providers/github'
import Credentials from 'next-auth/providers/credentials'
import { signup, login } from '@built/client'

// NOTE: @built/client is imported here, not in lib/sdk.ts, because this
// file is framework-level configuration, not a feature module. The playbook
// rule (only lib/sdk.ts imports @built/client) applies to feature code;
// auth infrastructure is explicitly exempt.

const builtApiUrl = process.env.NEXT_PUBLIC_BUILT_API_URL ?? 'http://a.built.local:8080'

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    GitHub({
      clientId: process.env.AUTH_GITHUB_ID ?? process.env.GITHUB_CLIENT_ID ?? '',
      clientSecret: process.env.AUTH_GITHUB_SECRET ?? process.env.GITHUB_CLIENT_SECRET ?? '',
    }),
    Credentials({
      credentials: {
        username: { label: 'Username', type: 'text' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(credentials) {
        if (!credentials?.username || !credentials?.password) return null
        try {
          const result = await login(builtApiUrl, {
            username: credentials.username as string,
            password: credentials.password as string,
          })
          if (result?.data?.access_token) {
            return {
              id: result.data.actor_id,
              name: credentials.username as string,
              builtToken: result.data.access_token,
              builtUsername: credentials.username as string,
            }
          }
          return null
        } catch {
          return null
        }
      },
    }),
  ],
  callbacks: {
    async signIn({ user, account, profile }) {
      // Credentials provider sets builtToken in authorize(); just allow it through.
      if (account?.provider === 'credentials') return true

      if (account?.provider !== 'github') return false

      // GitHub's profile has `login` (the username) — cast through unknown to satisfy TS
      const githubProfile = profile as unknown as { login?: string }
      const rawLogin = githubProfile.login ?? user.email?.split('@')[0] ?? `user_${account.providerAccountId}`

      // Backend requires [a-z0-9][a-z0-9_-]*[a-z0-9], 2-30 chars.
      // Lowercase and replace any disallowed chars (GitHub allows only alphanumerics + hyphens).
      const username = rawLogin
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '-')   // replace disallowed chars with hyphen
        .replace(/^-+|-+$/g, '')        // strip leading/trailing hyphens
        .slice(0, 30)                   // max 30 chars
        || `u${account.providerAccountId.slice(0, 8)}` // fallback if all chars stripped

      const displayName = user.name ?? username

      // Deterministic password from GitHub provider ID only — stable across secret rotations.
      const password = `gh_${account.providerAccountId}_builtsocial_v1`

      // Try login first (returning user). If that fails, sign them up.
      try {
        const result = await login(builtApiUrl, { username, password })
        if (result.data?.access_token) {
          user.builtToken = result.data.access_token
          user.builtUsername = username
          return true
        }
      } catch (e) {
        console.log('[auth] login attempt failed, trying signup:', String(e))
      }

      try {
        const result = await signup(builtApiUrl, {
          username,
          display_name: displayName,
          password,
        })
        if (result.data?.access_token) {
          user.builtToken = result.data.access_token
          user.builtUsername = username
          return true
        }
        console.error('[auth] signup returned no token:', result)
      } catch (e) {
        console.error('[auth] signup failed:', String(e))
      }

      return false
    },

    async jwt({ token, user }) {
      // `user` is only present on the first sign-in; persist the Built fields into the JWT
      // user.builtToken / builtUsername are declared in types/next-auth.d.ts
      if (user) {
        token.builtToken = user.builtToken
        token.builtUsername = user.builtUsername
      }
      return token
    },

    async session({ session, token }) {
      // session.builtToken / builtUsername are declared in types/next-auth.d.ts
      session.builtToken = token.builtToken
      session.builtUsername = token.builtUsername
      return session
    },
  },

  pages: {
    signIn: '/auth/signin',
    error: '/auth/error',
  },
})
