# Built Frontend — Plan

*Phase 0 artifact. Awaiting approval before Phase 1 starts.*

---

## The target

A Next.js 15 frontend that gives makers a Thingiverse-quality experience on top of the Built protocol. By the end of Phase 4 the seven-step backend demo has a real UI — no curl, no Swagger. The frontend is deployed separately from the backend; all API calls go through `@built/client`.

---

## Repo structure

Frontend lives at `frontend/` in the same repo as `backend/`. When repos eventually split, the only change is replacing `"@built/client": "file:../backend/sdk/typescript"` with a versioned npm package — no other code changes.

```
frontend/
  app/              — Next.js App Router pages and layouts
  components/       — Shared UI components
  lib/              — SDK wrappers, auth helpers, utilities
  public/           — Static assets
  playbook/         — Frontend architectural decisions (source of truth)
  plan.md           — This file
  backlog.md        — Out-of-scope ideas
  package.json
  next.config.ts
  tsconfig.json
  tailwind.config.ts
```

---

## Phase breakdown

| Phase | Name | Output | Gate |
|---|---|---|---|
| 0 | Planning | `plan.md` | Your approval |
| 1 | Playbook v0 + skeleton | Playbook files, Next.js scaffold, working SDK call | Your review + approval |
| 2 | Read-only experience | All browse/discover/view pages, no auth | Lighthouse 95+, SSR on every page |
| 3 | 3D viewer + auth + publishing | FCStd viewer, signup/login, publish flow | New user → publish → share in <5 min |
| 4 | Social | Follow, pin, built, remix, notifications | All 7 demo steps flow through UI |
| 5 | Polish + launch readiness | Onboarding, a11y, i18n scaffold, analytics | Stranger lands, understands, publishes |

---

## Phase 1 — Sub-agent task list

Ten tasks. All playbook authoring and scaffolding — no feature pages yet.

### Task 1: `playbook/00-meta.md`
How the frontend playbook works: what it is, how sub-agents use it (read before working, cite in summaries), review process (every code round against `11-review-checklist.md`), how to update it, out-of-scope handling (`backlog.md`). Mirror the backend's 00-meta structure but adapt for a UI project. Return: file + one-paragraph summary.

### Task 2: `playbook/01-architecture.md`
App Router structure and layering rules:
- `app/` segments own data fetching (server components call SDK directly)
- `components/` split into `ui/` (pure presentational, shadcn primitives), `features/` (domain-aware, may have Tanstack Query), `layouts/`
- `lib/sdk.ts` — single module that creates the SDK client from env vars; nothing else imports the SDK directly
- `lib/auth.ts` — session token management
- Dependency rule: `app/` → `components/features/` → `components/ui/` → `lib/`; no upward imports
- No hand-rolled `fetch` anywhere — import `@built/client` only through `lib/sdk.ts`
- Include the full directory tree
- Document the env vars: `NEXT_PUBLIC_BUILT_API_URL` (backend base URL, e.g. `http://localhost:8001`; must be publicly reachable in production), `NEXT_PUBLIC_INSTANCE_DOMAIN` (the AP instance domain shown to users)

Return: file + summary + any architecture questions.

### Task 3: `playbook/05-sdk-usage.md`
How `@built/client` is consumed:
- Server components: import from `lib/sdk.ts`, call SDK functions directly, pass session token from cookies/headers
- Client components: never call SDK directly; use Tanstack Query hooks defined in `lib/queries/` that wrap SDK calls
- Mutations: always invalidate relevant queries; optimistic updates pattern for follow/pin/built
- Error mapping: SDK errors (RFC 7807 problem+json) mapped to typed `AppError` at the `lib/` boundary — never leaked raw to UI
- The SDK `@built/client` is a local package (`file:../backend/sdk/typescript`); the `generate` script inside it regenerates `schema.d.ts` from `backend/openapi.json`
- Adding a new endpoint: fix OpenAPI spec in backend → `cd backend/sdk/typescript && npm run generate` → wrapper function in `src/clients/` → frontend TypeScript picks it up

Return: file + summary.

### Task 4: `playbook/06-server-vs-client.md`
Decision tree for RSC vs client components:
- Default: server component (no directive needed)
- Use `'use client'` only when: needs `useState`/`useEffect`, event handlers, browser APIs, Tanstack Query hooks, real-time updates
- Banned in server components: `useState`, `useEffect`, event handlers, `localStorage`, browser globals
- Banned in client components: direct SDK calls, async data fetching without Tanstack Query
- The 3D viewer is always client-only (`'use client'`, lazy-loaded with `dynamic(..., { ssr: false })`)
- Document the wrapping pattern: server component fetches data → passes to client component as props → client component manages interactivity

Return: file + summary.

### Task 5: `playbook/11-review-checklist.md`
Exact checklist applied to every frontend code round. Categories:
- **Architecture**: no direct SDK import outside `lib/sdk.ts`, no hand-rolled fetch, no business logic in `app/` segments (data fetching only), no server component anti-patterns
- **Type safety**: no `any`, no `as any` casts except at genuine AP boundary, all props typed, all SDK responses narrowed before use
- **Performance**: no `use client` without justification comment, no `useEffect` for data fetching (use Tanstack Query), images use `next/image`, fonts use `next/font`
- **SEO**: every page has `generateMetadata` or static `metadata`, every model page has JSON-LD, `og:image` must exist
- **Accessibility**: interactive elements have `aria-label`, color contrast AA, keyboard navigation tested
- **Testing**: new page = new E2E test, new component = RTL smoke test, mutation = Tanstack Query invalidation test
- **SDK**: new backend endpoint needed → update OpenAPI → regenerate → wrapper function → use SDK; never bypass
- **Copy**: use `publish`/`remix`/`build`/`pin`; never `upload`/`vault`/`workspace`; build counts phrased "X people have built this"

Return: file + summary.

### Task 9: `playbook/02-conventions.md`
Naming conventions, file structure, and constants discipline:
- **Component naming**: `[PrimitiveSingular][FeaturePascalCase][ActionPascalCase]` — e.g. `CardModelSummary`, `DialogActorFollow`, `FormModelPublish`
- **Form naming**: `Form[Feature][Action]`
- **Hook naming**: `use[Action?][Domain][Detail?]` — `useModels`, `useModel(id)`, `usePublishModel`, `usePinModel`
- **File naming**: kebab-case everywhere
- **Constants**: `SCREAMING_SNAKE_CASE` for enums, `UPPER_SNAKE_CASE` for config, `ROUTES` object for all named routes
- **No hardcoded strings in JSX** — always a named constant or i18n key, even in English-only contexts
- **ROUTES object** for the Built domain: `home`, `actorProfile(username)`, `modelDetail(username, slug)`, `search`, `publish`, `settings`
- **Copy rules**: use `publish`/`remix`/`build`/`pin`/`actor`/`model`; never `upload`/`vault`/`workspace`/`user`

Return: file + summary.

### Task 10: `playbook/03-testing.md`
Testing strategy:
- **Toolchain**: Vitest for unit tests, React Testing Library for component tests, Playwright for E2E
- **New page** → new Playwright E2E test
- **New component** → RTL smoke test: renders without crash, key props render correctly
- **New mutation hook** → test that `invalidateQueries` fires on success
- **Three-state test for every async component**: loading skeleton renders, empty state renders with CTA, error state renders with retry button
- **Form tests**: invalid input shows error message; valid submit calls `onSubmit` with correct shape
- **No testing implementation details** — test behavior and output, not internal state

Return: file + summary.

### Task 6: Next.js project scaffold
**Run `npx create-next-app frontend-app` (or equivalent from the `frontend/` directory) — do NOT manually create the project structure. Use the scaffolded output as the base.**

Create the `frontend/` directory as a working Next.js 15 project:
- `package.json` with: `next@15`, `react@19`, `typescript`, `tailwindcss@4`, `shadcn-ui`, `@tanstack/react-query`, `"@built/client": "file:../backend/sdk/typescript"`
- `tsconfig.json` — strict mode, path aliases (`@/` → `./src/` or `./`)
- `next.config.ts` — no special config yet, but document where env vars come from
- `tailwind.config.ts` — base setup, ready for design tokens
- `.env.local.example` with `NEXT_PUBLIC_BUILT_API_URL=http://localhost:8001` and `NEXT_PUBLIC_INSTANCE_DOMAIN=a.built.local:8000` (in production, `NEXT_PUBLIC_BUILT_API_URL` must be the publicly reachable backend URL)
- `lib/sdk.ts` — creates SDK client from `NEXT_PUBLIC_BUILT_API_URL` env var
- `app/layout.tsx` — root layout with Tanstack Query provider, dark mode class
- `app/page.tsx` — placeholder landing page
- `app/health/page.tsx` — a server component that calls `getNodeInfo(BUILT_API_URL)` and renders the result; this is the "hello world" that proves the SDK is wired

Return: scaffold created, `npm run dev` starts without errors, health page renders NodeInfo data.

### Task 7: CI setup
`.github/workflows/frontend-ci.yml`:
- `npm run build` — must pass
- `npm run typecheck` — `tsc --noEmit`
- `npm run lint` — `next lint` + `eslint` rules enforcing no bare fetch
- `npm run test` — Vitest (unit + component tests)

ESLint rule: forbid `fetch(` calls that target the backend domain — all API calls must go through `@built/client`.

Return: CI file + summary.

### Task 8: Playbook review
Read all seven playbook files and the scaffold. Cross-check: do the layers in 01 match the SDK usage in 05? Does 06 align with the scaffold's actual component structure? Do the naming conventions in 02 match the component structure in 01? Do the testing rules in 03 align with the review checklist in 11? Any gaps or contradictions? Return: gap list only.

---

## Open questions — resolved

| # | Question | Blocks | Resolution |
|---|---|---|---|
| 1 | **Auth provider** | Phase 3 | **Resolved.** Email/password only for v0.1. No GitHub OAuth. Backend's `POST /auth/signup` + `POST /auth/login` are sufficient. No NextAuth.js needed in Phase 1. |
| 2 | **API URL env var** | Phase 1 skeleton | **Resolved.** Single `NEXT_PUBLIC_BUILT_API_URL=http://localhost:8001`. Used in both server components and client components. No duplication, no proxy. In production this must be the publicly reachable backend URL. |
| 3 | **occt-import-js availability** | Phase 3 | **Resolved.** Verify `npm info occt-import-js` before Phase 3 starts. Not blocking Phase 1. |
| 4 | **`frontend/` structure** | Phase 1 scaffold | **Resolved.** Use `npx create-next-app` default output — whatever it produces (likely flat `app/` without `src/`). The scaffold MUST be created with `npx create-next-app`, not manually. See Task 6. |
| 5 | **Tailwind version** | Phase 1 scaffold | **Resolved.** Tailwind v4 + shadcn experimental Tailwind v4 support. Confirm compatibility with `npx create-next-app` output before scaffolding. |
| 6 | **Image strategy for model thumbnails** | Phase 2 | **Resolved.** `next/image` with `remotePatterns` allowing the backend domain. No CDN. Must work purely from backend IPFS proxy `/ipfs/{cid}`. |

---

## Phase 1 success criteria

- All 7 playbook files exist: `00-meta.md`, `01-architecture.md`, `02-conventions.md`, `03-testing.md`, `05-sdk-usage.md`, `06-server-vs-client.md`, `11-review-checklist.md`
- `npm install` completes without errors (including `@built/client` local package resolution)
- `npm run dev` starts and serves on port 3000
- `GET /health` page renders real NodeInfo data from the running backend (proves SDK is wired)
- `npm run build` produces a clean build with no TypeScript errors
- CI workflow file committed and passing
- No code written beyond the skeleton and health page

---

## Phase 2 preview (detail after Phase 1 approval)

Six sub-agents:
1. Landing page (trending, stats, recent activity)
2. User profile page (`/@username`)
3. Model detail page (`/@username/model-slug`) — metadata, lineage, builders
4. Search page with filters
5. Federated timeline (anonymous read)
6. Global: 404, error boundaries, loading states, `generateMetadata` on all pages

---

*Awaiting your approval to start Phase 1.*
