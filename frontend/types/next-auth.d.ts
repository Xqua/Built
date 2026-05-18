// Type augmentation for NextAuth v5 (Auth.js)
// Extends the built-in Session, User, and JWT types to include Built API token fields.

import type { DefaultSession } from 'next-auth'

declare module 'next-auth' {
  interface Session extends DefaultSession {
    /** The Built API access token for authenticated backend requests. */
    builtToken?: string
    /** The Built username (GitHub login). */
    builtUsername?: string
  }

  interface User {
    builtToken?: string
    builtUsername?: string
  }
}

// The JWT interface lives in @auth/core/jwt which next-auth/jwt re-exports.
// We augment @auth/core/jwt because that's where the interface is declared.
declare module '@auth/core/jwt' {
  interface JWT {
    builtToken?: string
    builtUsername?: string
  }
}
