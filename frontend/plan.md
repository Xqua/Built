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

Eight tasks. All playbook authoring and scaffolding — no feature pages yet.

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
- Document the env vars: `BUILT_API_URL` (backend base URL, e.g. `http://localhost:8001`), `NEXT_PUBLIC_INSTANCE_DOMAIN` (the AP instance domain shown to users)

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

### Task 6: Next.js project scaffold
Create the `frontend/` directory as a working Next.js 15 project:
- `package.json` with: `next@15`, `react@19`, `typescript`, `tailwindcss@4`, `shadcn-ui`, `@tanstack/react-query`, `"@built/client": "file:../backend/sdk/typescript"`
- `tsconfig.json` — strict mode, path aliases (`@/` → `./src/` or `./`)
- `next.config.ts` — no special config yet, but document where env vars come from
- `tailwind.config.ts` — base setup, ready for design tokens
- `.env.local.example` with `BUILT_API_URL=http://localhost:8001` and `NEXT_PUBLIC_INSTANCE_DOMAIN=a.built.local:8000`
- `lib/sdk.ts` — creates SDK client from `BUILT_API_URL` env var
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
Read all five playbook files and the scaffold. Cross-check: do the layers in 01 match the SDK usage in 05? Does 06 align with the scaffold's actual component structure? Any gaps or contradictions? Return: gap list only.

---

## Open questions — need answers before or during Phase 1

| # | Question | Blocks | My current lean |
|---|---|---|---|
| 1 | **Auth provider** | Phase 3 | The bootstrap prompt says "GitHub OAuth primary" but the backend only has email/password. GitHub OAuth needs either a backend OAuth endpoint or a frontend NextAuth.js integration that exchanges a GitHub token for a Built JWT. Which approach? My lean: NextAuth.js in the frontend with a custom provider that calls `POST /auth/signup` on first login. Needs a backend `/auth/github` endpoint eventually. |
| 2 | **`BUILT_API_URL` in server components** | Phase 1 skeleton | Server components run on the Next.js server and call the backend directly. In Docker, this is `http://api-a:8000` (internal). For local dev, it's `http://localhost:8001`. These are different from what the browser sees. We need two env vars: `BUILT_API_URL` (server-side internal URL) and `NEXT_PUBLIC_BUILT_API_URL` (client-side public URL for any client-side SDK calls). Or we proxy all API calls through Next.js route handlers. My lean: two env vars, document clearly. |
| 3 | **occt-import-js availability** | Phase 3 | The spec assumes this exists on npm. Verify: `npm info occt-import-js` — is it published, maintained, what's the bundle size? If it's large (>500KB), the 150KB initial JS budget requires strict lazy-loading. |
| 4 | **`frontend/` structure** | Phase 1 scaffold | Use `src/` subdirectory (`frontend/src/app/`) or flat (`frontend/app/`)? Next.js supports both. My lean: flat (no `src/`) — simpler, less nesting. |
| 5 | **Tailwind 4 vs 3** | Phase 1 scaffold | Tailwind 4 is out (uses CSS-first config, no `tailwind.config.js`). shadcn/ui has experimental Tailwind 4 support. The bootstrap prompt says "Tailwind 4" — confirm this before scaffolding. |
| 6 | **Image strategy for model thumbnails** | Phase 2 | Thumbnails are IPFS CIDs served via `/ipfs/{cid}` on the backend. `next/image` can optimize them but needs `remotePatterns` in `next.config.ts` to allow the backend domain. Also: backend serves them via kubo proxy — is this fast enough or do we need a CDN? |

---

## Phase 1 success criteria

- All 5 playbook files exist: `00-meta.md`, `01-architecture.md`, `05-sdk-usage.md`, `06-server-vs-client.md`, `11-review-checklist.md`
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
