# Server vs Client Components

## 1. The Default Rule

Every component is a server component. No directive is needed. Opt into `"use client"` only when one of the specific conditions below applies. If you are not sure whether a component needs to be a client component, it does not.

---

## 2. When to Add `"use client"`

Add `"use client"` only when the component needs one or more of:

- `useState`, `useReducer`, `useRef`, or `useContext`
- Event handlers (`onClick`, `onChange`, `onSubmit`)
- Browser-only APIs (`window`, `document`, `localStorage`, `navigator`)
- TanStack Query hooks (`useQuery`, `useMutation`, `useQueryClient`)
- Third-party libraries that require a browser context
- The 3D viewer — always, no exceptions (see §6)

If none of these apply, remove the directive.

Every `"use client"` directive must be accompanied by a one-line comment stating which condition applies: `// use client: needs useState for toggle state` or `// use client: TanStack Query mutation`.

---

## 3. The Page / Client Split

Every interactive route has exactly two files:

```
app/(public)/feature/   ← or (auth)/ for protected routes
├── page.tsx      ← server component: data fetching only
└── client.tsx    ← client component: interactivity
```

No other naming is acceptable. `*-view.tsx`, `*-form.tsx`, and `existing-feature-client.tsx` are all forbidden. Always `page.tsx` and `client.tsx`.

### `page.tsx` — Server Component
- Never has `"use client"`
- Fetches all initial data by calling `lib/sdk.ts` directly
- Passes fetched data to the client component as `initial*` props
- Contains no JSX beyond the client component, Suspense boundaries, and metadata exports

```tsx
// app/(public)/@[username]/[slug]/page.tsx
import { sdk } from "@/lib/sdk"
import { ModelDetailClient } from "./client"
import { ModelDetailSkeleton } from "@/components/features/models/skeleton"
import { Suspense } from "react"

export default async function ModelDetailPage({
  params,
}: {
  params: { username: string; slug: string }
}) {
  const model = await sdk.models.getModel(params.username, params.slug)
  return (
    <Suspense fallback={<ModelDetailSkeleton />}>
      <ModelDetailClient
        initialModel={model}
        username={params.username}
        slug={params.slug}
      />
    </Suspense>
  )
}
```

### `client.tsx` — Client Component
- Always starts with `"use client"`
- Receives `initial*` props — never fetches on mount for data the server already has
- Owns all interactivity: state, event handlers, dialogs, forms
- Renders the page layout using named components from `components/`

```tsx
// app/(public)/@[username]/[slug]/client.tsx
"use client"

import { useModel } from "@/lib/queries/models"

type ModelDetailClientProps = {
  initialModel: unknown  // Type is unknown here — the hook's useQuery narrows it via the SDK's return type
  username: string
  slug: string
}

export function ModelDetailClient({ initialModel, username, slug }: ModelDetailClientProps) {
  const { data: model } = useModel(username, slug, { initialData: initialModel })
  // all interactivity here
}
```

### Client Export Naming

The export name is the route feature in PascalCase followed by `Client`:

| Route | Client export |
|---|---|
| `models/` | `ModelsClient` |
| `models/[username]/[slug]/` | `ModelDetailClient` |
| `@[username]/` | `ActorProfileClient` |
| `search/` | `SearchClient` |

### Static Pages

If a page has zero interactivity and zero mutations, `client.tsx` is not required. `page.tsx` renders the full output as a server component. This is the exception — most app pages need a client component.

---

## 4. Forbidden in Server Components

```ts
// ❌ React hooks
useState, useEffect, useRef, useReducer, useContext

// ❌ Event handlers
onClick, onChange, onSubmit

// ❌ Browser globals
localStorage, sessionStorage, document, window, navigator

// ❌ TanStack Query hooks
useQuery, useMutation, useQueryClient, useInfiniteQuery

// ❌ Direct SDK import
import { BuiltClient } from "@built/client"
// Use lib/sdk.ts instead — never import @built/client directly
```

---

## 5. Forbidden in Client Components

```ts
// ❌ Direct SDK calls without TanStack Query
const model = await sdk.models.getModel(username, slug)

// ❌ async/await data fetching in the component body without useQuery
export function ModelDetailClient() {
  const [model, setModel] = useState(null)
  useEffect(() => {
    sdk.models.getModel(username, slug).then(setModel)
  }, [])
  // server already has this data — don't throw it away
}

// ❌ useEffect used only to fetch data the server already passed
useEffect(() => {
  fetchModel().then(setModel)
}, [])
// Use initialData in the TanStack Query hook instead
```

---

## 6. The 3D Viewer Rule

The 3D viewer is always a client component loaded with `ssr: false`. The `occt-import-js` library uses browser APIs and will crash during SSR. Never attempt to render it on the server.

```typescript
// components/viewer/model-viewer.tsx
"use client"
import dynamic from "next/dynamic"
import { ModelViewerSkeleton } from "./model-viewer-skeleton"

const ModelViewerImpl = dynamic(
  () => import("./model-viewer-impl"),
  { ssr: false, loading: () => <ModelViewerSkeleton /> }
)

export function ModelViewer(props: ModelViewerProps) {
  return <ModelViewerImpl {...props} />
}
```

No other component requires `ssr: false`. The viewer is the single exception.

---

## 7. Dialog Data Loading

**Do not** use `onOpenChange` to trigger data fetching. `onOpenChange` fires only for user-initiated state transitions (Escape key, overlay click, close button). When a parent component programmatically opens a dialog by setting `open={true}`, `onOpenChange` is not called with `true`. Any fetch placed there will silently not run.

Use `useEffect([open])` for all data loading and reset logic:

```typescript
// ✅ Correct — fires reliably on every open, regardless of who opened it
useEffect(() => {
  if (!open) {
    resetState()
    return
  }
  // load data here
}, [open])

// onOpenChange propagates close events to the parent — nothing else
<Dialog open={open} onOpenChange={onOpenChange}>
```

**Forbidden:**
```typescript
// ❌ Silently skipped when parent sets open={true} programmatically
async function handleOpenChange(next: boolean) {
  onOpenChange(next)
  if (next && !loaded) {
    const data = await loadThings()
    setThings(data)
  }
}
```

The `open === false` branch of the effect is also the correct place to reset transient dialog state (search text, selection, fetched list). Resetting in `onOpenChange` misses programmatic closes.

---

## 8. `initial*` Props and Local State

Pass `initialData` directly to the TanStack Query hook — never into `useState`:

```typescript
// ✅ Best practice — no local state needed
const { data: model } = useModel(username, slug, { initialData: initialModel })
```

If local mutations are needed (optimistic delete, inline edit), use `useState` initialised from the prop and a sync effect to stay in sync with server refreshes:

```typescript
// ✅ Correct — local mutations + server refresh support
const [items, setItems] = useState(initialItems)

useEffect(() => {
  setItems(initialItems)
}, [initialItems])

function handleDelete(id: string) {
  setItems(prev => prev.filter(item => item.id !== id))
  // mutation call
}
```

**Forbidden:**
```typescript
// ❌ useState without sync effect — router.refresh() updates are silently ignored
const [items] = useState(initialItems)
```

Prefer `invalidateQueries` over manual `setQueryData`. The re-fetch keeps data consistent and re-attaches any server-computed fields.

---

## 9. Decision Flowchart

```
Does the component need browser APIs, event handlers, or useState?
  YES → "use client"
  NO  → Is it only fetching data and rendering?
          YES → server component, no directive
          NO  → Does it use TanStack Query?
                  YES → "use client"
                  NO  → server component
```

When in doubt: remove `"use client"` and see if the build passes.

---

## 10. Wrapping Pattern

Server component fetches; client component handles interactivity.

```typescript
// app/(public)/@[username]/[slug]/page.tsx (server)
import { sdk } from "@/lib/sdk"
import { ModelDetailClient } from "./client"
import { ModelDetailSkeleton } from "@/components/features/models/skeleton"
import { Suspense } from "react"

export default async function ModelDetailPage({ params }) {
  const model = await sdk.models.getModel(params.username, params.slug)
  return (
    <Suspense fallback={<ModelDetailSkeleton />}>
      <ModelDetailClient
        initialModel={model}  // Type is unknown here — the hook's useQuery narrows it via the SDK's return type
        username={params.username}
        slug={params.slug}
      />
    </Suspense>
  )
}

// app/(public)/@[username]/[slug]/client.tsx
"use client"
import { useModel } from "@/lib/queries/models"

export function ModelDetailClient({ initialModel, username, slug }: {
  initialModel: unknown  // Type is unknown here — the hook's useQuery narrows it via the SDK's return type
  username: string
  slug: string
}) {
  const { data: model } = useModel(username, slug, { initialData: initialModel })
  // all interactivity here
}
```

The server component eliminates the loading state entirely — the client component hydrates from `initialData` and is interactive from the first paint. Subsequent mutations invalidate the query and re-fetch in the background.

---

## Relation to Other Rules

- `05-sdk-usage.md`: server components call `lib/sdk.ts` directly; client components never call the SDK — they use TanStack Query hooks from `lib/queries/`
- `02-conventions.md`: client export names follow `[Feature]Client` convention; `initial*` prop prefix is mandatory
- `11-review-checklist.md`: every `"use client"` directive must have a justification comment if the reason is not obvious from the component body
