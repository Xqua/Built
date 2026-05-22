# 08 — State Management and Cache

*Authoritative reference for TanStack Query usage, cache invalidation, optimistic updates, and the `initialData` pattern. Read before writing any data-fetching or mutation code.*

---

## 1. The two-layer model

State in Built frontend has exactly two layers:

| Layer | Owner | Where |
|---|---|---|
| **Server state** | TanStack Query | `lib/queries/` hooks — fetched, cached, revalidated |
| **UI state** | React `useState` | Component-local: open/closed, active tab, form input |

Nothing else. No Zustand, no Redux, no Context for data. TanStack Query owns all server-fetched data. `useState` owns transient UI state that doesn't survive navigation.

---

## 2. Query key structure

Query keys are defined once per domain at the top of each query file. Never inline at the call site.

```typescript
// lib/queries/models.ts
export const modelKeys = {
  all:     () => ['models'] as const,
  detail:  (username: string, slug: string) => ['models', username, slug] as const,
  byActor: (username: string) => ['models', 'actor', username] as const,
  search:  (params: SearchParams) => ['models', 'search', params] as const,
  replies: (objectUri: string) => ['models', 'replies', objectUri] as const,
}

// lib/queries/actors.ts
export const actorKeys = {
  all:         () => ['actors'] as const,
  detail:      (username: string) => ['actors', username] as const,
  followers:   (username: string) => ['actors', 'followers', username] as const,
  following:   (username: string) => ['actors', 'following', username] as const,
  collections: (username: string) => ['actors', 'collections', username] as const,
}

// lib/queries/collections.ts
export const collectionKeys = {
  all:    () => ['collections'] as const,
  detail: (username: string, slug: string) => ['collections', username, slug] as const,
  items:  (username: string, slug: string) => ['collections', username, slug, 'items'] as const,
}

// lib/queries/search.ts
export const searchKeys = {
  results: (params: SearchParams) => ['search', params] as const,
}

// lib/queries/feeds.ts
export const feedKeys = {
  timeline: (type: string) => ['feeds', 'timeline', type] as const,
  trending: () => ['feeds', 'trending'] as const,
  suggestions: () => ['feeds', 'suggestions'] as const,
}

// lib/queries/notifications.ts
export const notificationKeys = {
  list: () => ['notifications'] as const,
  unread: () => ['notifications', 'unread'] as const,
}
```

Key hierarchy: `[domain, ...specifics]`. `invalidateQueries({ queryKey: modelKeys.all() })` invalidates every model query. `invalidateQueries({ queryKey: modelKeys.detail(u, s) })` invalidates only that detail view.

---

## 3. `initialData` pattern

Server components fetch data and pass it to client components as `initialData`. This seeds the TanStack Query cache before first render — no loading skeleton on initial page load.

```typescript
// page.tsx (server component)
const model = await sdk.models.getModel(username, slug)
return <ModelDetailClient initialModel={model} username={username} slug={slug} />

// client.tsx (client component)
"use client"
export function ModelDetailClient({ initialModel, username, slug }) {
  const { data: model } = useModel(username, slug, { initialData: initialModel })
  // renders immediately; TanStack revalidates in background
}
```

Rules:
- `initialData` prop type is `unknown` at the component boundary — the hook's `useQuery` narrows it via SDK return types
- Never pass SDK types through component props — let the hook own the type
- Never put `initialData` into `useState` — pass it directly to `useQuery`

---

## 4. Standard read hook pattern

```typescript
// lib/queries/models.ts
"use client"
import { useQuery } from '@tanstack/react-query'
import { sdk } from '@/lib/sdk'

export function useModel(
  username: string,
  slug: string,
  options?: { initialData?: unknown }
) {
  return useQuery({
    queryKey: modelKeys.detail(username, slug),
    queryFn: () => sdk.models.getModel(username, slug),
    initialData: options?.initialData,
    staleTime: 30_000,      // 30s before background refetch
  })
}
```

`staleTime` defaults:
- Model detail, actor profile: 30s
- Search results, timelines: 0 (always refetch on focus)
- Notifications: 0
- Collections: 30s

---

## 5. Mutation pattern — invalidate on success

```typescript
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

Always invalidate the broadest relevant scope on success, not just the item that changed. Prefer `invalidateQueries` over manual `setQueryData` — re-fetching keeps server-computed fields consistent.

---

## 6. Optimistic update pattern (social actions)

Use for actions where latency matters: Pin, Like, Boost, Follow, Comment submit.

```typescript
export function usePinModel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ username, slug, token }: PinInput) =>
      authedSdk(token).models.pinModel(username, slug),

    onMutate: async ({ username, slug }) => {
      await queryClient.cancelQueries({ queryKey: modelKeys.detail(username, slug) })
      const prev = queryClient.getQueryData(modelKeys.detail(username, slug))
      queryClient.setQueryData(modelKeys.detail(username, slug), (old: any) => ({
        ...old,
        pin_count: (old?.pin_count ?? 0) + 1,
        pinned_by_me: true,
      }))
      return { prev }
    },

    onError: (_, { username, slug }, context) => {
      if (context?.prev) {
        queryClient.setQueryData(modelKeys.detail(username, slug), context.prev)
      }
    },

    onSettled: (_, __, { username, slug }) => {
      queryClient.invalidateQueries({ queryKey: modelKeys.detail(username, slug) })
    },
  })
}
```

The pattern: cancel → snapshot → optimistic update in `onMutate`. Roll back in `onError`. Invalidate in `onSettled` (runs on both success and error, ensures eventual consistency).

---

## 7. Infinite / paginated queries

For timelines, comment threads, and collection items:

```typescript
export function useCommentThread(objectUri: string) {
  return useInfiniteQuery({
    queryKey: modelKeys.replies(objectUri),
    queryFn: ({ pageParam }) =>
      sdk.models.getReplies(objectUri, { cursor: pageParam, page_size: 20 }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (lastPage) => lastPage.next_cursor ?? undefined,
  })
}
```

The `cursor` param is opaque — never constructed client-side, only passed back from `next_cursor` in the response. See `04-api-design.md §3` for cursor format.

---

## 8. Mutation + cache for federated data

Federated data (comments, likes, boosts from remote instances) arrives via background polling or WebSocket (v0.3+). For v0.2, the pattern is:

1. After a mutation that creates federated data (post comment, like), invalidate the relevant query
2. The re-fetch will show the current server state including any federated responses that arrived
3. No client-side merging of AP activities — always trust the server's aggregated view

```typescript
export function useCreateComment() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ objectUri, content, inReplyTo, token }: CommentInput) =>
      authedSdk(token).comments.createComment({ objectUri, content, inReplyTo }),
    onSuccess: (_, { objectUri }) => {
      // Invalidate the replies collection for the object
      queryClient.invalidateQueries({ queryKey: modelKeys.replies(objectUri) })
      // Also invalidate notifications in case this surfaces a reply
      queryClient.invalidateQueries({ queryKey: notificationKeys.list() })
    },
  })
}
```

---

## 9. `useState` + `useEffect` sync for local mutations

When a component needs local optimistic state AND must stay in sync with server refreshes:

```typescript
// Correct — sync effect keeps local state current after router.refresh() or invalidation
const [items, setItems] = useState(initialItems)
useEffect(() => { setItems(initialItems) }, [initialItems])

function handleRemove(id: string) {
  setItems(prev => prev.filter(item => item.id !== id))
  removeItem.mutate({ id })
}
```

Without the sync effect, `router.refresh()` or `invalidateQueries` updates are silently ignored by the component's local state. Always pair `useState(initialValue)` with `useEffect([initialValue])` when the initial value can update.

---

## 10. Error handling

SDK errors follow RFC 7807 `application/problem+json`. In `queryFn`, let the SDK throw — TanStack Query captures in `isError`/`error`. Do not swallow errors:

```typescript
// Correct
queryFn: () => sdk.models.getModel(username, slug)

// Wrong — breaks TanStack error state and retry logic
queryFn: async () => {
  try { return await sdk.models.getModel(username, slug) }
  catch { return null }
}
```

In server components:
```typescript
try {
  const model = await sdk.models.getModel(username, slug)
  return <ModelDetailClient initialModel={model} />
} catch (err) {
  const p = err as { status?: number; detail?: string }
  throw new AppError(p.status ?? 500, p.detail ?? 'Unknown error')
}
```

---

## 11. Session token handling

`authedSdk(token)` creates an authenticated client. The token comes from:
- **Server components**: `getSessionToken()` from `lib/auth.ts` (reads `built_session` cookie)
- **Client mutations**: the mutation receives the token from the caller, usually read from the TanStack Query client or passed via props from the server

Client components never read `cookies()` — that API is server-only. The access token for mutations is resolved in the mutation's `mutationFn` argument, not stored in component state.

---

## 12. Forbidden patterns

| Pattern | Violation |
|---|---|
| `useEffect(() => { fetch(...) }, [])` | Effect-based fetching — use `useQuery` |
| `const [data, setData] = useState(null); useEffect(() => sdk.get().then(setData), [])` | Same violation |
| `sdk.*` called directly in a client component body | Must be wrapped in `useQuery`/`useMutation` from `lib/queries/` |
| Inline query keys: `useQuery({ queryKey: ['models', u, s], ... })` | Define in domain key object |
| `try/catch` that returns `null` on error in `queryFn` | Swallows errors, breaks TanStack retry |
| `useState(initialData)` without `useEffect([initialData])` sync | Silent stale state on refetch |
| `setQueryData` for data the server could refetch | Prefer `invalidateQueries` |
