# Data Fetching Rule

## Rule

All data flows through two dedicated layers: Tuyau query functions in `queries/` and TanStack Query hooks in `hooks/api/`. No client component fetches data any other way.

---

## `queries/[model].ts` — Tuyau Query Functions

```
queries/flows.ts
queries/datasets.ts
queries/organizations.ts
queries/session.ts
```

- `"use server"` directive is required as the first line of every query file
- Every function is `async`, explicitly typed, and wraps a single Tuyau client call
- `page.tsx` calls these directly for SSR — hooks call them reactively on the client
- Functions are named with plain verbs: `getFlows`, `getFlowByIdOrSlug`, `createFlow`, `deleteFlowById`
- All calls go through `tuyauClient` from `@frontend/lib/connectors/tuyau-client` — never raw `fetch()`

```ts
"use server"

import type { Flow, Job } from "@alias3/backend/shared"
import { tuyauClient } from "@frontend/lib/connectors/tuyau-client"
import { tryCatchLog } from "@frontend/lib/utils/logger"
import type { GetByIdOrSlug, PatchRequestBody, QueryOfT } from "@frontend/types/adonis"
import { validateIdOrSlug } from "@frontend/lib/utils/miscellaneous"

/**
 * Get all flows with optional filtering
 * @param select Whether to filter flows by "all" or "created-by-org"
 * @returns An array of flows if successful, otherwise null
 */
export async function getFlows({ select }: QueryOfT<typeof tuyauClient.flows.$get> = {}) {
    try {
        const response = await tuyauClient.flows.$get({ query: { select } }).unwrap()

        return response.success ? (response.data as Flow[]) : null
    } catch (error) {
        tryCatchLog("getFlows", error)
    }

    return null
}

/**
 * Get flow by ID or slug
 * @param id The ID of the flow (used if slug is not provided)
 * @param slug The slug of the flow (used if id is not provided)
 * @returns The flow if successful, otherwise null
 */
export async function getFlowByIdOrSlug({ id, slug }: GetByIdOrSlug) {
    validateIdOrSlug("getFlowByIdOrSlug", id, slug)

    try {
        if (id) {
            const response = await tuyauClient.flows({ flow_id: id }).$get().unwrap()

            return response.success ? (response.data as Flow) : null
        } else if (slug) {
            const response = await tuyauClient.flows.slug({ flow_slug: slug }).$get().unwrap()

            return response.success ? (response.data as Flow) : null
        }
    } catch (error) {
        tryCatchLog("getFlowByIdOrSlug", error)
    }

    return null
}

/**
 * Create a new flow
 * @param body The details of the flow to be created
 * @returns The created flow if successful, otherwise null
 */
export async function createFlow(body: Parameters<typeof tuyauClient.flows.$post>[0]) {
    try {
        const response = await tuyauClient.flows.$post(body).unwrap()

        return response.success ? (response.data as Flow) : null
    } catch (error) {
        tryCatchLog("createFlow", error)
    }

    return null
}

/**
 * Update flow by ID
 * @param id The ID of the flow to be updated
 * @param body The flow details to be updated
 * @returns The updated flow if successful, otherwise null
 */
export async function updateFlowById(id: number, body: PatchRequestBody<typeof tuyauClient.flows>) {
    try {
        const response = await tuyauClient.flows({ flow_id: id }).$patch(body).unwrap()

        return response.success ? (response.data as Flow) : null
    } catch (error) {
        tryCatchLog("updateFlowById", error)
    }

    return null
}

/**
 * Delete flow by ID
 * @param id The ID of the flow to be deleted
 * @returns The deleted flow if successful, otherwise null
 */
export async function deleteFlowById(id: number) {
    try {
        const response = await tuyauClient.flows({ flow_id: id }).$delete().unwrap()

        return response.success ? (response.data as Flow) : null
    } catch (error) {
        tryCatchLog("deleteFlowById", error)
    }

    return null
}

/**
 * Get all jobs attached to a flow
 * @param id The ID of the flow to get jobs for
 * @returns An array of jobs if successful, otherwise null
 */
export async function getJobsByFlowId(id: number) {
    try {
        const response = await tuyauClient.flows({ flow_id: id }).jobs.$get().unwrap()

        return response.success ? (response.data as Job[]) : null
    } catch (error) {
        tryCatchLog("getJobsByFlowId", error)
    }

    return null
}
```

### Query function rules

1. **`"use server"` directive**: ALWAYS the first line of every query file
2. **JSDoc comments**: Document purpose, parameters, and return type on every function
3. **`tryCatchLog`**: Use `tryCatchLog` from `@frontend/lib/utils/logger` in every catch block — never `console.warn` or `console.error`
4. **Return null**: Return `null` on error, never `undefined`
5. **`.unwrap()`**: Always call `.unwrap()` on Tuyau responses before accessing data
6. **Success check**: Always check `response.success` before returning data
7. **Type assertions**: Cast `response.data` to the backend type: `as Flow`, `as Flow[]`
8. **Type parameters**: Use `Parameters<typeof tuyauClient.path>` for body types, `QueryOfT<>` for query params, `PatchRequestBody<>` for patch bodies
9. **Validation helpers**: Call `validateIdOrSlug` / `validateIdsOrSlugs` before branching on optional params
10. **No session handling**: Query functions receive only what they need — they never read auth state or cookies directly

---

## `hooks/api/[model].ts` — TanStack Query Hooks

```
hooks/api/useFlows.tsx
hooks/api/useDatasets.tsx
hooks/api/useSession.tsx
```

- Every file requires `"use client"` as the first line
- `useQuery` for reads, `useMutation` for writes
- Query keys are defined once at the top as a `const` object — never inlined at the call site
- Every mutation's `onSuccess` calls `queryClient.invalidateQueries` on the relevant keys
- Request/response types come from `Parameters<typeof tuyauClient...>` — never typed by hand

```ts
"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import type { Flow, Job } from "@alias3/backend/shared"
import {
    createFlow,
    deleteFlowById,
    getFlowByIdOrSlug,
    getFlows,
    getJobsByFlowId,
    updateFlowById,
} from "@frontend/queries/flows"
import useSessionContext from "@frontend/hooks/api/useSession"
import { useOrganizationsContext } from "@frontend/components/providers/organization"
import queryConfig from "@frontend/config/queries"
import type { GetByIdOrSlug, PatchRequestBody } from "@frontend/types/adonis"
import type { tuyauClient } from "@frontend/lib/connectors/tuyau-client"

const flowKeys = {
    all: ["flows"] as const,
    detail: (id: number | string) => ["flow", id] as const,
    jobs: (id: number) => ["jobsByFlowId", id] as const,
}

/**
 * Get all flows with optional filtering
 */
export function useFlows(
    { select }: { select?: "all" | "created-by-org" } = {},
    initialData?: Flow[] | null
) {
    const { user } = useSessionContext()
    const { organization } = useOrganizationsContext()

    return useQuery({
        queryKey: flowKeys.all,
        queryFn: () => getFlows({ select }),
        initialData,
        enabled: Boolean(user) && Boolean(organization),
        ...queryConfig,
    })
}

/**
 * Get flow by ID or slug
 */
export function useFlowByIdOrSlug(
    { id, slug }: GetByIdOrSlug,
    initialData?: Flow | null
) {
    const { user } = useSessionContext()
    const { organization } = useOrganizationsContext()

    return useQuery({
        queryKey: flowKeys.detail(id ?? slug ?? ""),
        queryFn: () => getFlowByIdOrSlug({ id, slug }),
        initialData,
        enabled: Boolean(user) && Boolean(organization) && Boolean(id ?? slug),
        ...queryConfig,
    })
}

/**
 * Get all jobs attached to a flow, with optional live polling
 */
export function useJobsByFlowId(
    id: number,
    initialData?: Job[] | null,
    refetchInterval?: number
) {
    const { user } = useSessionContext()
    const { organization } = useOrganizationsContext()

    return useQuery({
        queryKey: flowKeys.jobs(id),
        queryFn: () => getJobsByFlowId(id),
        initialData,
        enabled: Boolean(user) && Boolean(organization) && Boolean(id),
        refetchInterval,
        staleTime: 0,
        ...queryConfig,
    })
}

/**
 * Create a new flow
 */
export function useCreateFlow() {
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: (body: Parameters<typeof createFlow>[0]) => createFlow(body),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: flowKeys.all })
        },
    })
}

/**
 * Update flow by ID
 */
export function useUpdateFlowById() {
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: ({ id, body }: { id: number; body: PatchRequestBody<typeof tuyauClient.flows> }) =>
            updateFlowById(id, body),
        onSuccess: (_data, { id }) => {
            queryClient.invalidateQueries({ queryKey: flowKeys.all })
            queryClient.invalidateQueries({ queryKey: flowKeys.detail(id) })
        },
    })
}

/**
 * Delete flow by ID
 */
export function useDeleteFlowById() {
    const queryClient = useQueryClient()

    return useMutation({
        mutationFn: (id: number) => deleteFlowById(id),
        onSuccess: (_data, id) => {
            queryClient.invalidateQueries({ queryKey: flowKeys.all })
            queryClient.invalidateQueries({ queryKey: flowKeys.detail(id) })
        },
    })
}
```

### Hook rules

1. **`"use client"` directive**: ALWAYS the first line of every hook file
2. **JSDoc comments**: One-line JSDoc on every exported hook function
3. **Auth guard**: Every read hook checks `enabled: Boolean(user) && Boolean(organization)` — queries never fire for unauthenticated or organization-less users
4. **Query keys**: Defined once as a `const` object at the top of the file — never inlined at the call site
5. **`initialData`**: Accept `initialData` as an optional parameter for SSR hydration from `page.tsx`
6. **`queryConfig`**: Spread `...queryConfig` for consistent stale/cache defaults
7. **Mutation invalidation**: Every `onSuccess` invalidates all affected query keys
8. **`refetchInterval` + `staleTime: 0`**: For live-polled data only — omit both for standard reads
9. **One hook per query**: Each query function has exactly one hook — do not combine reads

### Naming convention

| Operation | Hook name |
|---|---|
| List | `useFlows` |
| Single | `useFlowByIdOrSlug(params)` |
| Create | `useCreateFlow` |
| Update | `useUpdateFlowById` |
| Delete | `useDeleteFlowById` |

---

## Stateless auth guard

Every read hook must guard against firing before auth is resolved. The pattern is always:

```ts
const { user } = useSessionContext()
const { organization } = useOrganizationsContext()
```

Then in `useQuery`:

```ts
enabled: Boolean(user) && Boolean(organization),
```

For detail hooks that also require a resource ID:

```ts
enabled: Boolean(user) && Boolean(organization) && Boolean(id),
```

This is stateless in the sense that the auth context is read from providers — there is no local auth state, no `useState` for the user, and no conditional rendering to guard the hook call. The `enabled` flag does all the work.

---

## Tuyau type helpers

Use these utilities from `@frontend/types/adonis` to derive types from the Tuyau client rather than writing them by hand:

| Helper | Use case | Example |
|---|---|---|
| `QueryOfT<typeof tuyauClient.path.$get>` | Query param type for GET routes | `{ select }: QueryOfT<typeof tuyauClient.flows.$get>` |
| `Parameters<typeof fn>[0]` | Body type for any query function | `Parameters<typeof createFlow>[0]` |
| `PatchRequestBody<typeof tuyauClient.path>` | Body type for PATCH routes | `PatchRequestBody<typeof tuyauClient.flows>` |

Never write request or response types by hand. If the type cannot be derived from the Tuyau client or `@alias3/backend/shared`, something is wrong with the query function signature.

---

## Rule: no inline data fetching in client components

Client components receive data from TanStack Query hooks. They do not own the fetch lifecycle.

**Correct:**

```tsx
"use client"

import { useFlows } from "@frontend/hooks/api/useFlows"

export default function FlowsContent({ initialData }: { initialData: Flow[] | null }) {
    const { data: flows, isLoading, isError } = useFlows({}, initialData)

    // ...
}
```

**Forbidden:**

```tsx
// useEffect + fetch: no cache, no deduplication, no query key
useEffect(() => {
    fetch("/api/flows").then(r => r.json()).then(setFlows)
}, [])

// useState for server data: bypasses TanStack Query entirely
const [flows, setFlows] = useState<Flow[]>([])

// tuyauClient called directly in component: runs on every render
const response = await tuyauClient.flows.$get().unwrap()
```

The `initialData` props passed down from `page.tsx` seed the TanStack Query cache — they do not replace the hook. The hook is always called; `initialData` just prevents a loading flash on first render.

---

## Relation to other rules

- Query functions are called by `page.tsx` following the page/content split rule — the server component fetches, the client content component renders
- Mutation hooks invalidate query keys so lists and detail views stay in sync automatically
- The ui-states rule requires every hook consumer to handle `isLoading`, `isError`, and empty data as explicit JSX branches
