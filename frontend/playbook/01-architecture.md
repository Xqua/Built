# 01 — Architecture

## Directory Structure

```
frontend/
  app/                         — Next.js App Router
    (public)/                  — public routes (no auth required)
      page.tsx                 — homepage (trending, recent activity)
      /@[username]/
        page.tsx               — actor profile
        client.tsx             — ActorProfileClient
      /@[username]/[slug]/
        page.tsx               — model detail
        client.tsx             — ModelDetailClient
      /search/
        page.tsx               — search results
        client.tsx             — SearchClient
    (auth)/                    — protected routes (redirect to login if no session)
      /publish/
        page.tsx               — publish new model
        client.tsx             — PublishClient
      /settings/
        page.tsx               — account settings
        client.tsx             — SettingsClient
      /timeline/
        page.tsx               — home feed (authenticated)
        client.tsx             — TimelineClient
    layout.tsx                 — root layout (TanstackQueryProvider, dark mode class)
    not-found.tsx
    error.tsx
  components/
    ui/                        — shadcn primitives only (5-gate rule)
    cards/
      models/                  — CardModelSummary, CardModelDetail, ...
      actors/                  — CardActorProfile, ...
      activity/                — CardActivityItem, ...
    dialogs/
      auth/                    — DialogAuthLogin, DialogAuthSignup
      models/                  — DialogModelDelete, ...
      actors/                  — DialogActorFollow, ...
    sheets/
      models/                  — SheetModelLineage, ...
    forms/
      models/                  — FormModelPublish, FormModelEdit
      auth/                    — FormAuthLogin, FormAuthSignup
    popovers/
      models/                  — PopoverModelStats, ...
    dropdowns/
      models/                  — DropdownModelActions, ...
      actors/                  — DropdownActorActions, ...
    tooltips/
      remix/                   — TooltipRemixChain, ...
    alerts/
      models/                  — AlertModelDeleteConfirm, ...
    tabs/
      models/                  — TabsModelDetail, ...
      actors/                  — TabsActorProfile, ...
    layouts/                   — page-level layout wrappers, nav, footer
  lib/
    sdk.ts                     — single SDK client factory (only place @built/client is imported)
    auth.ts                    — session token management (read/write cookies)
    queries/                   — TanStack Query hooks by domain
      models.ts                — useModels, useModel, usePublishModel, usePinModel, ...
      actors.ts                — useActor, useFollowActor, ...
      search.ts                — useSearch
      timeline.ts              — useTimeline
      activity.ts              — useActivity
      federation.ts            — federation-related query hooks
    types/                     — domain type re-exports from SDK + frontend-only types
    constants.ts               — ROUTES object, app-wide constants
  public/                      — static assets
  playbook/                    — architectural decisions (source of truth)
  plan.md
  backlog.md
  package.json
  next.config.ts
  tsconfig.json
  tailwind.config.ts
  .env.local.example
```

## Page / Client Split Rule

Every interactive route has exactly two files: `page.tsx` (server, data loading) and `client.tsx` (client, interactivity).

### `page.tsx` — Server Component
- Never contains `"use client"`
- Fetches all initial data via SDK through `lib/sdk.ts`
- Passes fetched data to the client component as `initial*` props
- Its only JSX: `<FeatureClient initialX={x} />` plus optional `<Suspense>` boundaries and `generateMetadata`
- No layout, no visual chrome, no business logic

```tsx
// app/(public)/@[username]/[slug]/page.tsx
import { getModel } from "@/lib/sdk"
import { ModelDetailClient } from "./client"

export default async function ModelDetailPage({ params }) {
  const model = await getModel(params.username, params.slug)
  return <ModelDetailClient initialModel={model} />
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

import { CardModelDetail } from "@/components/cards/models/detail"
import { TabsModelDetail } from "@/components/tabs/models/detail"

type ModelDetailClientProps = {
  initialModel: Model
}

export function ModelDetailClient({ initialModel }: ModelDetailClientProps) {
  // ...
}
```

### Client Export Naming
The export name is the route feature name in PascalCase + `Client`:

| Route | Client export |
|---|---|
| `/@[username]/` | `ActorProfileClient` |
| `/@[username]/[slug]/` | `ModelDetailClient` |
| `/search/` | `SearchClient` |
| `/publish/` | `PublishClient` |
| `/timeline/` | `TimelineClient` |

### Props Convention
Server-fetched data passed to the client component is always prefixed with `initial`:

```tsx
type ModelDetailClientProps = {
  initialModel: Model
  initialBuilders: Actor[]
}
```

### Static Pages
Pages with zero interactivity may skip `client.tsx`. The `page.tsx` renders the full output as a server component. This is the exception — most app pages need a client component.

## Component Taxonomy

### `components/ui/` — Shadcn Primitives Only
Shadcn-generated primitives live here. No feature vocabulary, no domain logic. Adding a new primitive requires all five gates to pass (see `02-conventions.md` §5-gate rule). This directory is never the target of extraction work — it is the source of primitives that extraction wraps.

### `components/[type]/[feature]/name.tsx` — Compound Components
Extracted named components. All raw shadcn primitive usage is wrapped here — no inline `<Dialog>`, `<Card>`, `<Sheet>`, etc. in page files or other feature components.

**Types:** `cards/`, `dialogs/`, `sheets/`, `forms/`, `popovers/`, `dropdowns/`, `tooltips/`, `alerts/`, `tabs/`

**Features:** `models/`, `actors/`, `remix/`, `search/`, `auth/`, `activity/`, `pins/`

**Naming:** `[PrimitiveSingular][FeaturePascalCase][ActionPascalCase]`

| File path | Component name |
|---|---|
| `components/cards/models/summary.tsx` | `CardModelSummary` |
| `components/dialogs/actors/follow.tsx` | `DialogActorFollow` |
| `components/forms/models/publish.tsx` | `FormModelPublish` |
| `components/sheets/models/lineage.tsx` | `SheetModelLineage` |
| `components/alerts/models/delete-confirm.tsx` | `AlertModelDeleteConfirm` |

### `components/layouts/` — Page-Level Layout Wrappers
Navigation, footer, and page-level chrome. Not route-specific; shared across multiple pages.

## Data Flow — Three Tiers

**Tier 1 — Route segments** (`app/`): own data fetching. Server components call the SDK via `lib/sdk.ts` and pass results down as props. No client state at this tier.

**Tier 2 — Feature components** (`components/[type]/[feature]/`): own client state via TanStack Query hooks from `lib/queries/`. Mutations live here. These components may call query hooks; they never call the SDK directly.

**Tier 3 — Primitives** (`components/ui/`): pure presentational. No data fetching, no query hooks. Only UI hooks are permitted (`useState`, `useRef`, `useId`).

## Import Rules (enforced by ESLint)

| Rule | Reason |
|---|---|
| `@built/client` imported ONLY in `lib/sdk.ts` | Single choke point for all API access |
| `lib/sdk.ts` imported ONLY in server components and `lib/queries/*.ts` | SDK never reaches client bundle directly |
| No `fetch()` targeting the backend anywhere | All API calls go through `@built/client` |
| No `components/` file imports from `app/` | Components are consumers, not dependents of routes |
| No upward imports (child → parent directory) | Prevents circular dependencies |

Dependency direction: `app/` → `components/[type]/[feature]/` → `components/ui/` → `lib/`

## Environment Variables

| Variable | Purpose | Example (dev) |
|---|---|---|
| `NEXT_PUBLIC_BUILT_API_URL` | Backend base URL. Used in both server and client components via `lib/sdk.ts`. In production must be the publicly reachable backend URL. | `http://localhost:8001` |
| `NEXT_PUBLIC_INSTANCE_DOMAIN` | The ActivityPub instance domain shown to users in handles and federation context. | `a.built.local:8000` |

Both vars are `NEXT_PUBLIC_*` so the same var is available server-side (Node) and client-side (browser) without duplication. There is no separate server-only API URL.

## Key Architectural Constraints

**3D viewer is always client-only.** The FreeCAD/STEP viewer is `"use client"` and loaded with `dynamic(..., { ssr: false })`. It must never be SSR'd — the WASM runtime is browser-only.

```tsx
const ModelViewer3D = dynamic(() => import("@/components/viewer/model-viewer"), {
  ssr: false,
})
```

**Auth state lives in cookies.** Server components read the session token from cookies via `lib/auth.ts`. There is no NextAuth.js in Phase 1 — the backend's `POST /auth/login` returns a token that is stored as a cookie and read back on subsequent requests.

**All pagination is cursor-based.** The SDK returns `next_cursor` on paginated responses. There is no page-number pagination anywhere in the frontend. TanStack Query's `useInfiniteQuery` is the correct hook for all paginated lists.

## Open Architecture Questions

1. **Route group auth guard**: should the `(auth)/` group use a middleware redirect or a server component check in each `page.tsx`? Middleware is cleaner but requires the session token to be readable at the edge.
2. **Image remotePatterns**: `next/image` needs `remotePatterns` configured for the backend IPFS proxy (`/ipfs/{cid}`). The exact hostname pattern depends on whether `NEXT_PUBLIC_BUILT_API_URL` is a static value at build time or dynamic. If dynamic (env var only at runtime), a wildcard pattern or `unoptimized` fallback may be needed.
3. **TanStack Query server prefetch**: the current model uses `initial*` props to seed client state. A `HydrationBoundary` + `prefetchQuery` pattern would let server-fetched data flow directly into the query cache, eliminating the `useState(initialX)` boilerplate. Worth considering before Phase 2 pages land.
