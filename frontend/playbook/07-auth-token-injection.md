# 07 — Auth Token Injection

*Defines how the backend bearer token reaches every SDK call. This pattern is the authoritative answer to "where does the token come from?" — read it before adding a new query, mutation, or server-side fetch.*

---

## 1. The rule

**Call sites do not pass the auth token. The SDK resolves it.**

Every wrapper in `lib/sdk.ts` that calls a viewer-context endpoint resolves the bearer token through `resolveAuthToken()`. Call sites — server components, client hooks, mutation handlers — call the SDK by name and the token is injected automatically.

Threading `token` through props, options, and closures is a playbook violation. It is the bug class that produces silent unauth refetches (`is_following: null` after a successful follow, profile data missing fields the viewer should see, etc.). The chain is too long to keep correct by discipline alone.

If a future endpoint requires the token to make a decision, you do not add a `token` prop — you add the call to a wrapper in `lib/sdk.ts` that uses `resolveAuthToken()`.

---

## 2. Why module-level state cannot be the answer alone

The naive fix — "store the current token in a module-level variable" — works in the browser but is **catastrophic on the server**.

The Next.js server is a long-lived Node process handling many users concurrently on the same event loop. Module-level variables persist for the entire process lifetime and are shared across every request. If request A from Alice sets `_currentToken = aliceJwt` and request B from Bob arrives mid-flight and sets `_currentToken = bobJwt`, Alice's render will resume from an `await` and read Bob's token. The backend then returns Bob's view of the data into Alice's HTML. This is not a UI bug — it is an authorization leak.

The correct primitive on the server is **request-scoped state**. Next.js scopes `cookies()`, `headers()`, and NextAuth's `auth()` per-request via Node's `AsyncLocalStorage`. As long as the token resolution path goes through one of those, it is safe.

In the browser, the process serves exactly one user, so a module-level token IS safe — it's effectively a per-user singleton.

The split is therefore mandatory:

| Context | Token source | Why it's safe |
|---|---|---|
| Server | `auth()` from NextAuth → reads `next/headers` cookies | Next.js scopes per-request via `AsyncLocalStorage` |
| Client | Module-level `_clientToken`, synced from `useSession()` | One browser process = one user |

Any future refactor that violates this split must be rejected at review.

---

## 3. The three pieces

### 3.1 `resolveAuthToken()` in `lib/sdk.ts`

The single function every SDK wrapper calls. Detects the runtime context and routes to the appropriate primitive.

```typescript
// lib/sdk.ts

let _clientToken: string | undefined

export function setClientToken(token: string | undefined): void {
  _clientToken = token
}

export async function resolveAuthToken(explicit?: string): Promise<string | undefined> {
  if (explicit) return explicit
  if (typeof window !== 'undefined') return _clientToken
  // Server context — dynamic import keeps next/headers out of the client bundle.
  try {
    const { auth } = await import('@/auth')
    const session = await auth()
    return session?.builtToken ?? undefined
  } catch {
    return undefined
  }
}
```

Resolution order (highest priority first):

1. **Explicit `accessToken` parameter** — for tests, scripts, or explicit overrides
2. **NextAuth `auth()`** — server context only (request-scoped)
3. **Module-level `_clientToken`** — client context only (synced from session)

The dynamic import of `@/auth` is load-bearing: a static import would drag `next/headers` into the client bundle and crash. The `try` swallows the failure if `@/auth` is unavailable (e.g. unit tests without Next.js context).

### 3.2 `<SessionTokenSync />` in `components/auth/session-token-sync.tsx`

A nothing-rendering client component that subscribes to NextAuth's session and pushes the token into the SDK module state.

```typescript
"use client"

import { useEffect } from 'react'
import { useSession } from 'next-auth/react'
import { setClientToken } from '@/lib/sdk'

export function SessionTokenSync(): null {
  const { data: session } = useSession()
  useEffect(() => {
    setClientToken(session?.builtToken)
  }, [session?.builtToken])
  return null
}
```

This is the *only* place that calls `setClientToken()`. Do not import `setClientToken` anywhere else. The session is the single source of truth.

### 3.3 Wired once at the providers root

```typescript
// app/providers.tsx
'use client'

import { SessionProvider } from 'next-auth/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useState } from 'react'
import { SessionTokenSync } from '@/components/auth/session-token-sync'

export function Providers({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(() => new QueryClient())
  return (
    <SessionProvider>
      <SessionTokenSync />
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </SessionProvider>
  )
}
```

`SessionTokenSync` must be a descendant of `SessionProvider` and a sibling/ancestor of every `useQuery` user. Mounting it once at the root satisfies both.

---

## 4. Writing a new SDK wrapper

When you add an SDK wrapper for a viewer-context endpoint, follow this shape exactly:

```typescript
// lib/sdk.ts

export async function getActorJson(username: string, accessToken?: string) {
  const token = await resolveAuthToken(accessToken)
  return _getActorJson(username, baseUrl, token)
}
```

Two non-negotiable points:

- The wrapper is `async` and `await`s `resolveAuthToken(accessToken)`. Without `await`, you'll pass a `Promise<string>` to the underlying SDK and get a runtime error.
- The wrapper accepts an optional `accessToken` parameter for override. This is for tests and edge cases; production code should never pass it.

For endpoints that **require** a token (mutations like `followActor`, settings writes), keep the `accessToken` parameter required — the type system should refuse to compile a call without a token. The mismatch between an unauthenticated read (silent `null` field) and an unauthenticated write (hard 401) is real: reads should be permissive at the type level so the SDK can resolve; writes should fail at compile time if you forgot.

---

## 5. Writing a new TanStack Query hook

```typescript
// lib/queries/<model>.ts

export function useActor(username: string, options?: { initialData?: unknown }) {
  const hasInitial = options?.initialData !== undefined
  return useQuery({
    queryKey: actorKeys.detail(username),
    queryFn: () => getActorJson(username),
    initialData: options?.initialData as ReturnType<typeof useQuery>['data'],
    initialDataUpdatedAt: hasInitial ? Date.now() : undefined,
    staleTime: hasInitial ? 30_000 : 0,
  })
}
```

The hook does not accept `token`. The hook does not read `useSession()`. The hook does not thread auth state through its `options`. The `queryFn` calls the SDK wrapper bare, and the SDK resolves the token. **This is the entire point of the pattern.**

If a future query needs a different cache scope per user (e.g. "list my drafts"), put the username in the query key — never the token. The token is plumbing; the username (or scope identifier) is data.

### 5.1 The `initialDataUpdatedAt` + `staleTime` pair is load-bearing

The two extra lines above (`initialDataUpdatedAt` and `staleTime`) are not optional polish. They fix a hydration race that silently breaks viewer-scoped fields on every SSR'd page if you omit them.

Without them, the sequence is:

```
1. Server renders page.tsx
   └─ getActorJson() → resolveAuthToken() → server-side auth() → token resolved
   └─ Backend returns { is_following: true, ... }
   └─ HTML embeds initialData with is_following: true   ✅

2. Browser receives HTML, hydrates
   └─ useActor mounts with initialData (cache populated with is_following: true)
   └─ Default staleTime is 0 → query is "stale" the moment it mounts
   └─ TanStack immediately schedules a refetch on mount               ⚠

3. <SessionTokenSync /> also mounts (same providers tree)
   └─ Its useEffect — which calls setClientToken(session.builtToken) —
      fires AFTER the commit phase
   └─ But the refetch was scheduled during commit, before any effect ran

4. The mount-refetch fires the SDK call
   └─ resolveAuthToken() → typeof window !== 'undefined' branch
   └─ Reads _clientToken → still undefined (the sync effect hasn't run yet)
   └─ getActorJson(...) goes to the backend with no Authorization header

5. Backend returns { is_following: null, ... } (correct behavior for unauth GET)
   └─ TanStack overwrites the cache with the unauth response
   └─ Components subscribed to the cache re-render
   └─ is_following: true → is_following: null → button reverts to "Follow"     ❌
```

The user sees the right state for ~10ms and then it visibly flips back. This was the model-detail Like-button bug.

**The fix telling TanStack "this initialData is fresh as of right now, treat it as fresh for the next 30 seconds":**

- `initialDataUpdatedAt: Date.now()` — anchors when the data became fresh. Without this, TanStack uses `0` (epoch) and the data is treated as ancient.
- `staleTime: 30_000` — keeps the data "fresh" (no auto-refetch on mount, focus, reconnect) for 30 seconds.

Together, they suppress the mount-time refetch. Invalidations from mutations still refetch immediately — by the time a user clicks something, the session sync has long since run, so the invalidation refetch carries the token.

30 seconds is an arbitrary middle ground: long enough that the session sync always wins the race in practice, short enough that hard-refreshes still get reasonably fresh data on stale pages.

**Apply this pattern to every query hook that accepts `initialData`.** If a hook doesn't accept `initialData`, no SSR data is being hydrated, so there's no race to win — the default `staleTime: 0` is correct.

---

## 6. Writing a server component fetch

```typescript
// app/(public)/[username]/page.tsx

import { getActorJson } from '@/lib/sdk'

export default async function Page({ params }: PageProps) {
  const { username } = await params
  const { data } = await getActorJson(username)
  // token resolved via auth() inside the SDK — no need to call getSessionToken() here
  return <Client initialActor={data} />
}
```

Server components do not call `getSessionToken()` and do not pass `token` props down to client components for SDK purposes. If you find yourself doing either of those things, the bug is upstream: the SDK wrapper isn't calling `resolveAuthToken()`. Fix the wrapper, not the call site.

**Exception**: tokens passed to client components for *non-SDK reasons* (e.g. a Bearer header on a custom upload form) are still valid — but those should be rare, and you should consider whether the upload should go through an SDK wrapper instead.

---

## 7. Writing a mutation

Mutations still take `token` explicitly in their input shape because they hard-require auth and the type system should refuse uncompilable calls:

```typescript
// lib/queries/actors.ts

interface FollowInput {
  actorUsername: string
  targetUsername: string
  targetActorUrl: string
  token: string  // required — mutation cannot proceed without it
}

export function useFollowActor() {
  return useMutation({
    mutationFn: async ({ actorUsername, targetActorUrl, token }: FollowInput) => {
      const { data, error } = await followActorSdk(actorUsername, targetActorUrl, token)
      if (error) throw new Error(typeof error === 'string' ? error : JSON.stringify(error))
      return data
    },
    // ... onMutate/onSettled
  })
}
```

The component calling `useFollowActor()` is responsible for obtaining the token. In practice, this is one of:

- A `token` prop passed from a server component (most common — for buttons rendered by authed pages)
- `useSession().data?.builtToken` (when you genuinely need the current client-side token in a component)

You may be tempted to make mutations also auto-resolve. **Do not.** A failed mutation due to a missing token is a hard 401 — surfacing the requirement at compile time prevents the runtime failure entirely. The cost of a few `token` props at mutation call sites is much lower than debugging "why does my POST 401 in production".

---

## 8. Why the SDK error contract matters here

`openapi-fetch` (and therefore every wrapper in `lib/sdk.ts`) returns `{ data, error }` rather than throwing. If you write:

```typescript
mutationFn: ({ actorUsername, targetActorUrl, token }) =>
  followActorSdk(actorUsername, targetActorUrl, token)
```

…and the SDK returns `{ data: undefined, error: { ... } }`, TanStack Query sees no thrown exception and fires `onSuccess`. The optimistic cache update sticks, the UI flips to "following", the user sees a green checkmark — and nothing actually happened on the server.

The mutation wrapper must check `error` and throw:

```typescript
mutationFn: async ({ actorUsername, targetActorUrl, token }) => {
  const { data, error } = await followActorSdk(actorUsername, targetActorUrl, token)
  if (error) throw new Error(typeof error === 'string' ? error : JSON.stringify(error))
  return data
}
```

This is independent of the auth-injection pattern but bites in the same place — they conspire to silently break the follow flow when either is missing. Always do both.

---

## 9. Forbidden patterns

```typescript
// ❌ Threading `token` through a hook's options
useActor(username, { token })

// ❌ Reading the session in every component
function Profile() {
  const { data: session } = useSession()
  const { data } = useQuery({
    queryFn: () => getActorJson(username, session?.builtToken),
  })
}

// ❌ Module-level token outside lib/sdk.ts
// (anywhere else)
let token: string | undefined

// ❌ Setting the client token from somewhere other than SessionTokenSync
setClientToken(someToken) // <- only the sync component does this

// ❌ Static import of `@/auth` in lib/sdk.ts
// (breaks the client bundle — must be dynamic import inside resolveAuthToken)
import { auth } from '@/auth'

// ❌ Mutation wrapper that doesn't check `error`
mutationFn: ({ ... }) => followActorSdk(...)

// ❌ Server component calling getSessionToken() only to pass the token to a child for SDK purposes
const token = await getSessionToken()
return <Client token={token} />  // ← the child uses it for getActorJson; should auto-resolve instead

// ❌ Query hook that accepts initialData but omits initialDataUpdatedAt + staleTime
//    — hydration race silently overwrites SSR viewer-scoped fields with unauth nulls
useQuery({
  queryKey: ...,
  queryFn: () => getX(...),
  initialData: ssrData,
  // Missing: initialDataUpdatedAt: Date.now()
  // Missing: staleTime: 30_000
})
```

---

## 10. The bug class this pattern eliminates

Every variant of the following stops being possible at the type/architecture level:

- **Stale closures**: a query's `queryFn` captured a `token` prop that was `undefined` on first render; subsequent refetches use the stale closure → unauth GET, `is_following: null`
- **Mismatched layers**: a server fetch was authenticated but the client refetch wasn't (different code paths, only one was updated)
- **Multi-observer corruption**: two `useQuery` hooks share the same `queryKey` and TanStack picks the wrong one's `queryFn` for refetches
- **Prop-drilling decay**: a deep component tree forgets to pass `token` down through one of fifteen intermediate components
- **Forgotten endpoints**: a new viewer-context endpoint is added, every existing call site is updated, but one new call site forgets to thread the token

All of these have the same symptom: an authenticated user sees `is_following: null` (or some other viewer-context field returning its unauthed default) on a page where they should see real data. All of these are eliminated by routing token resolution through `resolveAuthToken()`.

---

## 11. Review checklist additions

Add these to PR review for any change touching data fetching:

- [ ] No `token: string` in any `useQuery` or `useActor`-style options
- [ ] No `getSessionToken()` call in a `page.tsx` followed by passing `token` to a client component that only uses it for SDK calls
- [ ] Every new SDK wrapper for a viewer-context endpoint calls `await resolveAuthToken(accessToken)` and is `async`
- [ ] Every new mutation wrapper checks `error` from the SDK result and throws
- [ ] `setClientToken()` is not imported anywhere outside `components/auth/session-token-sync.tsx`
- [ ] `@/auth` is not statically imported in `lib/sdk.ts` (must be dynamic import inside `resolveAuthToken`)
- [ ] Every query hook that accepts `initialData` also sets `initialDataUpdatedAt: Date.now()` and a non-zero `staleTime` (see §5.1)

---

## 12. Extending the pattern

If you need a token-aware primitive that isn't covered by `resolveAuthToken()`:

- **Need a different cache scope per user?** Put the username (or actor id) in the query key. Never put the token in the key — token rotation would invalidate every query.
- **Need a "current user" hook on the client?** Use `useSession()` directly in the component. Do not duplicate session state in another module-level variable.
- **Need to bypass auto-resolution for a specific call?** Pass `accessToken` explicitly to the wrapper. Document why in a comment — these should be rare (tests, admin tools).
- **Building a new auth scheme (e.g. API keys for service-to-service)?** Add a parallel resolver `resolveApiKey()` next to `resolveAuthToken()`. Do not overload the token slot.
