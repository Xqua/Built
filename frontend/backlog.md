# Backlog

## Auth: NextAuth.js vs lib/auth.ts cookie pattern

**Playbook section:** 01-architecture.md § Key Architectural Constraints

The playbook specifies: "There is no NextAuth.js in Phase 1 — the backend's POST /auth/login returns a token that is stored as a cookie and read back on subsequent requests."

**Current state:** The codebase uses NextAuth.js (next-auth v5) for GitHub OAuth, importing `auth()` from `@/auth` in server components and `signOut` from `next-auth/react` in client components. This was the pre-existing implementation before the design system work.

**Required fix:** Replace NextAuth with `lib/auth.ts` cookie-based session management once the backend POST /auth/login endpoint is stable. Until then, NextAuth is the working auth layer.

**Scope:** nav.tsx, nav-actions.tsx, app/(auth)/ route group, lib/auth.ts

**Priority:** Before v0.2 — auth architecture should be resolved before adding more protected routes.

---

## Design system atoms — taxonomy placement (RESOLVED)

All `components/built/` files have been placed. The `settings/` feature category
was added to `components/cards/settings/` for settings-page-specific card components.
No playbook update needed — `cards/settings/` follows the existing `cards/[feature]/` pattern.

`components/built/` is now empty and can be deleted.
