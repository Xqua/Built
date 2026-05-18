# 05 — SDK Usage

*Defines how `@built/client` is consumed across every layer of the frontend. This file is the authoritative reference for data fetching patterns. Read it before writing any code that calls the backend.*

---

## 1. The rule

**`@built/client` is the only sanctioned way to call the Built API.**

Hand-rolled `fetch` calls to Built API paths are a playbook violation. The ESLint config enforces this with a `no-restricted-syntax` rule that flags any bare `fetch(` call. There are no exceptions. If you think you need an exception, read §10.

If an SDK method does not exist for a given endpoint:

1. Add or fix the endpoint in `backend/src/built/interface/api/`
2. Regenerate the OpenAPI spec: `cd backend && uv run python scripts/generate_openapi.py`
3. Regenerate the TypeScript types: `cd backend/sdk/typescript && npm run generate`
4. Add a named wrapper function in `backend/sdk/typescript/src/clients/`
5. Use the new function — the frontend picks it up automatically

Never bypass. Never add a `// eslint-disable` comment. Extend the SDK.

---

## 2. `lib/sdk.ts` — the only import point

`@built/client` is imported in exactly one file: `lib/sdk.ts`. Nothing outside this file may `import` from `@built/client` directly. All other modules consume the SDK through the exports of `lib/sdk.ts`.

```typescript
// lib/sdk.ts
import { createBuiltClient } from '@built/client'

const baseUrl = process.env.NEXT_PUBLIC_BUILT_API_URL ?? 'http://localhost:8001'

export const sdk = createBuiltClient({ baseUrl })

export function authedSdk(accessToken: string) {
  return createBuiltClient({ baseUrl, accessToken })
}
```

`sdk` is the unauthenticated client used in server components for public reads. `authedSdk(token)` creates a per-request authenticated client; it is called at the point where the access token is available (server component or mutation), never stored in module scope.

---

## `lib/auth.ts`

`lib/auth.ts` manages the session cookie used to authenticate requests. It is the only place in the frontend that reads or writes the session token.

```typescript
// lib/auth.ts — session token management
// Cookie name: built_session  
// Flags: HttpOnly, Secure (production), SameSite=Lax, Path=/
// Max-age: 7 days (matches JWT expiry)

export function getSessionToken(): string | undefined {
  // Server: read from request cookies via next/headers
  // Client: never called directly — use authedSdk(token) from mutations
}

export function setSessionToken(token: string): void {
  // Called after successful login/signup
  // Sets the built_session cookie via Next.js response cookies
}

export function clearSessionToken(): void {
  // Called on sign out
}
```

Rules for session token usage:
- Cookie name is `built_session`
- The server reads it via `cookies()` from `next/headers`
- Client components never read cookies directly — they receive the token from TanStack Query's mutation response and pass it to `authedSdk(token)` for authenticated mutations
- `getSessionToken()` is only called in server components or server actions; it must never be imported into a `"use client"` file

---

## 3. Server component pattern

Server components call the SDK directly and pass any required access token from cookies or request headers. They do not use TanStack Query — there is no React context on the server.

```typescript
// app/(public)/@[username]/page.tsx
import { sdk } from '@/lib/sdk'
import { getSessionToken } from '@/lib/auth'

export default async function ActorPage({ params }: { params: { username: string } }) {
  const actor = await sdk.actors.getActorJson(params.username)
  return <ActorProfileClient initialActor={actor} />
}
```

Rules for server components:
- Call `sdk.*` methods directly in the component body (they are async functions)
- For authenticated requests, call `authedSdk(token).method(...)` with a token resolved via `getSessionToken()`
- Do not call `sdk.*` inside event handlers or effects — those cannot exist in server components
- Pass fetched data down to client components as props (the `initialData` pattern — see §8)

---

## 4. Client component pattern — TanStack Query hooks only

Client components never call the SDK directly. Every SDK call from a client component goes through a TanStack Query hook defined in `lib/queries/`.

Query files live at:
```
lib/queries/
  actors.ts
  models.ts
  search.ts
  federation.ts
```

Each file is a client module (`"use client"`) that exports query key objects, read hooks, and mutation hooks for one domain.

```typescript
// lib/queries/actors.ts
"use client"
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { sdk } from '@/lib/sdk'

export const actorKeys = {
  all: ['actors'] as const,
  detail: (username: string) => ['actors', username] as const,
}

export function useActor(username: string, initialData?: unknown) {
  return useQuery({
    queryKey: actorKeys.detail(username),
    queryFn: () => sdk.actors.getActorJson(username),
    initialData,
  })
}
```

A client component imports and calls the hook:

```typescript
// components/features/actor-profile-client.tsx
"use client"
import { useActor } from '@/lib/queries/actors'

export function ActorProfileClient({
  username,
  initialActor,
}: {
  username: string
  initialActor: unknown
}) {
  const { data: actor, isLoading, isError } = useActor(username, initialActor)
  // ...
}
```

---

## 5. Mutation pattern

Every mutation must invalidate the relevant query keys in `onSuccess`. Optimistic updates are used for social actions (follow, pin, built, remix) to make the UI feel immediate.

### Standard mutation (invalidate on success)

```typescript
// lib/queries/models.ts
export function usePublishModel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: PublishModelInput) =>
      authedSdk(input.token).models.publishModel(input.username, input.body),
    onSuccess: (_, { username }) => {
      queryClient.invalidateQueries({ queryKey: modelKeys.byActor(username) })
    },
  })
}
```

### Optimistic mutation (social actions)

```typescript
// lib/queries/actors.ts
export function useFollowActor() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ username, targetUrl, token }: FollowActorInput) =>
      authedSdk(token).actors.followActor(username, targetUrl),
    onSuccess: (_, { username }) => {
      queryClient.invalidateQueries({ queryKey: actorKeys.detail(username) })
    },
  })
}
```

For social actions where latency matters (pin, built, remix), use `onMutate` to write an optimistic update and `onError` to roll it back. The TanStack Query docs cover the rollback pattern; follow it exactly — do not invent a custom approach.

---

## 6. Hook naming conventions

| Operation | Hook name |
|---|---|
| List | `useModels`, `useActors` |
| Single | `useModel(slug)`, `useActor(username)` |
| Create / publish | `usePublishModel` |
| Social: follow | `useFollowActor` |
| Social: pin | `usePinModel` |
| Social: built | `useBuiltModel` |
| Social: remix | `useRemixModel` |

The pattern is `use[Action?][Domain][Detail?]`. The domain is PascalCase singular for single-item hooks and PascalCase plural for list hooks.

---

## 7. Query key structure

Query key objects are defined once at the top of each query file. They are never inlined at the call site. The full set of key factories for each domain:

```typescript
// lib/queries/models.ts
export const modelKeys = {
  all: ['models'] as const,
  detail: (username: string, slug: string) => ['models', username, slug] as const,
  byActor: (username: string) => ['models', 'actor', username] as const,
  search: (params: SearchParams) => ['models', 'search', params] as const,
}

// lib/queries/actors.ts
export const actorKeys = {
  all: ['actors'] as const,
  detail: (username: string) => ['actors', username] as const,
}

// lib/queries/search.ts
export const searchKeys = {
  results: (params: SearchParams) => ['search', params] as const,
}
```

The key structure follows a `[domain, ...specifics]` hierarchy so that `invalidateQueries({ queryKey: modelKeys.all })` invalidates every model query and `invalidateQueries({ queryKey: modelKeys.detail(u, s) })` invalidates only a specific detail view.

---

## 8. `initialData` pattern

Server components fetch data and pass it to client components as `initialData`. This seeds the TanStack Query cache before the first render, eliminating the loading skeleton on the initial page load. The client component still owns re-fetching and background updates through the hook.

```typescript
// app/(public)/@[username]/page.tsx (server component)
const models = await sdk.models.getActorModels(username)
return <ModelsClient username={username} initialModels={models} />
```

```typescript
// components/features/models-client.tsx (client component)
"use client"
import { useActorModels } from '@/lib/queries/models'

export function ModelsClient({
  username,
  initialModels,
}: {
  username: string
  initialModels: unknown
}) {
  const { data: models } = useActorModels(username, { initialData: initialModels })
  // Renders immediately with server data; TanStack revalidates in background
}
```

The `initialData` prop type is `unknown` at the component boundary because the SDK response type is resolved inside the hook. Do not thread SDK types through component props — let the hook own the type.

---

## 9. Error mapping

SDK errors follow RFC 7807 `application/problem+json`. They must be caught and mapped to `AppError` at the `lib/` boundary. Raw SDK errors never reach UI components.

```typescript
// lib/errors.ts
export class AppError extends Error {
  constructor(public status: number, public detail: string) {
    super(detail)
    this.name = 'AppError'
  }
}
```

In `queryFn`, let the SDK throw — TanStack Query captures the error in `isError` / `error`. Do not swallow errors or convert them to `null` returns:

```typescript
// Correct — SDK throws on error; TanStack catches it
queryFn: () => sdk.models.getModel(username, slug)

// Wrong — swallowing errors breaks TanStack's error state
queryFn: async () => {
  try {
    return await sdk.models.getModel(username, slug)
  } catch {
    return null  // ← never do this
  }
}
```

In server components, wrap SDK calls with a try/catch that maps to `AppError` and then let Next.js error boundaries handle the rest:

```typescript
try {
  const model = await sdk.models.getModel(username, slug)
  return <ModelDetailClient initialModel={model} />
} catch (err) {
  const problem = err as { status?: number; detail?: string }
  throw new AppError(problem.status ?? 500, problem.detail ?? 'Unknown error')
}
```

---

## 10. Updating the SDK

When an endpoint does not exist or its response shape is wrong, fix it in the backend — do not work around it in the frontend.

Step-by-step:

1. Add or change the endpoint handler in `backend/src/built/interface/api/`
2. Regenerate the OpenAPI spec:
   ```bash
   cd backend && uv run python scripts/generate_openapi.py
   ```
3. Regenerate the TypeScript types:
   ```bash
   cd backend/sdk/typescript && npm run generate
   ```
4. Add or update the named wrapper function in `backend/sdk/typescript/src/clients/`
5. Verify the frontend compiles:
   ```bash
   cd frontend && npm run typecheck
   ```

The `schema.d.ts` file in the SDK is gitignored — it is generated fresh in CI. The hand-authored wrapper functions in `src/clients/` are committed and code-reviewed. Never commit `schema.d.ts`.

If the spec change is breaking (endpoint removed, required field added or removed, path parameter renamed, status code changed), a major SDK version bump is required. See `backend/playbook/10-openapi-and-sdk.md §6` for the full breaking-change policy.

---

## 11. Forbidden patterns

The following are playbook violations. They are caught by ESLint, the review checklist (`11-review-checklist.md`), or both.

| Pattern | Violation | Correct alternative |
|---|---|---|
| `fetch('/api/...')` anywhere | Bare fetch — always forbidden | Use `sdk.*` via a query hook |
| `import { ... } from '@built/client'` outside `lib/sdk.ts` | SDK imported at wrong layer | Import `sdk` or `authedSdk` from `@/lib/sdk` |
| `useEffect(() => { fetch(...) }, [])` | Effect-based data fetching | `useQuery` from `lib/queries/` |
| Calling `sdk.*` inside a client component body | SDK call without cache | Wrap in `useQuery` in `lib/queries/` |
| Inlining query keys at call sites | Uncoordinated invalidation | Define keys in the domain's key object |
| Swallowing SDK errors with `try/catch` returning `null` | Breaks TanStack error state | Let errors propagate; map at `lib/` boundary |
