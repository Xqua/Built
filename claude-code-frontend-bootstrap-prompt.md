# Claude Code: Bootstrap the Built Frontend

You are building the **Built frontend** — the Next.js application that gives makers a Thingiverse-quality experience on top of the Built protocol. The backend is complete: federation works end-to-end, the OpenAPI spec is locked, the TypeScript SDK is published and versioned.

Read these documents first, in this order, before doing anything:

1. `backend/docs/built-philosophy-and-design.md` — why this exists, the principles
2. `backend/docs/maker-commons-spec-v0.md` — the protocol spec
3. `backend/playbook/` — every backend architectural decision, especially `04-api-design.md` and `10-openapi-and-sdk.md`
4. `backend/sdk/typescript/README.md` — how to consume the SDK
5. The committed `backend/openapi.json` — the contract you're coding against

If any of these are missing, stop and ask me before proceeding.

---

## Critical operating constraints

### 1. Preserve your context. Work through sub-agents.

**Same rule as the backend.** You are the orchestrator. Plan, delegate, review, decide. Sub-agents do the file-reading, the component-writing, the test-running. If you find yourself opening a fifth file in the same turn, stop and spawn a sub-agent.

Each sub-agent gets: scoped task, relevant playbook sections, acceptance criteria, instructions to return a concise summary. Sub-agents may delegate further.

### 2. The frontend playbook is the source of truth.

Create `/frontend/playbook/` with these initial files:

```
00-meta.md                  — How to use the playbook
01-architecture.md          — App router structure, layering, data flow
02-conventions.md           — Naming, file structure, types, formatting
03-testing.md               — Unit, component, E2E coverage requirements
04-design-system.md         — Tokens, components, accessibility baseline
05-sdk-usage.md             — How the SDK is consumed; no hand-rolled fetch
06-server-vs-client.md      — RSC defaults, when to opt into client components
07-seo-and-meta.md          — Open Graph, JSON-LD, sitemap, RSS
08-state-and-cache.md       — Tanstack Query, server state, optimistic updates
09-i18n.md                  — Locale handling, copy strategy
10-perf-budget.md           — LCP, CLS, bundle size limits, image strategy
11-review-checklist.md      — Applied to every code round
```

Start with `00`, `01`, `05`, `06`, `11`. Grow the rest as decisions are needed.

### 3. The SDK is the only sanctioned way to talk to the backend.

Hand-rolled `fetch` calls are a playbook violation. Every backend interaction goes through the generated TypeScript SDK. If the SDK is missing a method, the answer is to fix the backend's OpenAPI spec and regenerate — never to bypass.

### 4. Every code round is reviewed against the playbook.

Sub-agent finishes work → review sub-agent diffs against `11-review-checklist.md` → you accept only when review passes. If the playbook needs to change, update it deliberately in a separate step.

---

## Phase plan — do not skip ahead

### Phase 0 — Planning

Read all the docs. Write `/frontend/plan.md` with: phase breakdown, sub-agent task list for Phase 1, open questions, success criteria. Show me. Wait for approval.

### Phase 1 — Playbook v0 + skeleton

Sub-agents author the initial playbook and produce a minimal Next.js skeleton:

- **Stack**: Next.js 15+ (App Router), React 19, TypeScript strict, Tailwind 4, shadcn/ui, Tanstack Query, the published Built SDK
- **Architecture**: RSC by default, client components only when interactivity demands it. Server-side data fetching via SDK in `app/` route segments. Client mutations through Tanstack Query wrappers around SDK calls.
- **SEO**: every public page server-rendered, Open Graph + Twitter Cards, JSON-LD for Models (schema.org/3DModel where applicable + Built's own context), per-page sitemap entries, RSS feeds for users and tags.
- **Design system**: shadcn primitives, custom tokens for the Built aesthetic (decided in `04-design-system.md` — sub-agent proposes, you approve). Dark mode from day one. WCAG AA baseline.
- **Testing**: Vitest for unit, React Testing Library for components, Playwright for E2E. Coverage gates enforced in CI.
- **Performance budget**: LCP < 2s on landing and model pages, CLS < 0.05, JS bundle < 150KB initial. Locked in `10-perf-budget.md`.

End of phase: I review playbook + skeleton + a working "hello world" page that successfully calls the SDK against a running backend.

### Phase 2 — Read-only experience

Sub-agents implement the entire browse/discover/view path, no auth, no mutations:

- Landing page with trending models, recent activity, instance stats
- User profile page (`/@username`): bio, models, builds, follows
- Model detail page (`/@username/model-slug`): metadata, 3D viewer placeholder, parameters readout, lineage (parent + remixes), builders list, license badge, download
- Search results page with format, license, tag filters
- Tag pages, collection pages
- Federated timeline page (anonymous read)
- 404, error boundaries, loading states everywhere

The 3D viewer can be a static thumbnail in this phase. Real viewer is Phase 3.

Quality gate: every public page renders server-side, scores 95+ on Lighthouse SEO and Best Practices, every page has correct Open Graph + JSON-LD, contract tests against the SDK pass at 100%.

### Phase 3 — 3D viewer + auth + publishing

- Integrate the existing occt-import-js + three.js viewer as a client component, lazy-loaded
- OAuth signin (GitHub primary, email secondary)
- Account setup, profile editing
- Model publish flow: drag FCStd → server uploads to backend → backend pins to IPFS → returns Model → UI shows it on the user's profile
- Edit / new version / delete
- License picker (SPDX), tag picker, parameter schema editor (basic in v0.1)

Quality gate: a new user can sign up, publish their first model, see it appear on their profile, share the URL externally, and have someone else open it and see the 3D viewer render — in under 5 minutes total.

### Phase 4 — Social

- Follow / unfollow makers
- Pin / unpin models (UI calls backend; backend handles the IPFS pin + Mirror activity)
- Built activity: "I built this" form with photo upload, machine, material, notes
- Remix flow: fork → upload modified file → publish → lineage visible on both sides
- Notifications inbox (federated activities involving you)
- Threaded comments on models
- Like / unlike

Quality gate: the seven-step backend demo now has a UI. Every interaction in the goal demo flows through the frontend without dropping to `curl`.

### Phase 5 — Polish & launch readiness

- Onboarding for new users (sample data, first-publish wizard)
- Empty states everywhere
- Accessibility audit (axe-core in CI, manual screen reader pass)
- i18n scaffolding (English first, French ready)
- Analytics (privacy-respecting — Plausible or self-hosted Matomo)
- Admin / moderation UI for instance operators
- Federation explorer (which instances we federate with, health stats)
- Documentation site for users and operators

Quality gate: a stranger can land on the homepage, understand what Built is, sign up, publish, get a URL they want to share. The demo doesn't need explanation.

---

## SDK consumption pattern (lock this in playbook 05)

The SDK lives at `backend/sdk/typescript/` and is consumed as a local package. Add it to `frontend/package.json` as:

```json
"@built/client": "file:../backend/sdk/typescript"
```

Every breaking backend change bumps the SDK semver. The frontend pins to a specific SDK version and upgrades deliberately. When the repos are eventually split into separate git repos, this becomes a versioned npm package — the import path in the frontend doesn't change.

- Server components call SDK methods directly with the user's session token
- Client components use Tanstack Query hooks that wrap SDK methods
- Mutations always invalidate the relevant queries; optimistic updates where UX demands it
- Errors from the SDK are mapped to typed application errors at the boundary, never leaked raw to UI

If you find yourself wanting to do a custom fetch, the answer is: extend the backend, regenerate the SDK, then use it. Never bypass.

---

## Out of scope for v0.1 frontend

- Native mobile apps
- Offline mode / PWA install
- Real-time websockets (poll via Tanstack Query for v0.1)
- Server-side FCStd manipulation (the viewer parses client-side)
- Bluesky bridge UI
- Anything not serving the seven-step demo

Scope discipline lives in the playbook. Useful-but-out-of-scope ideas go in `/frontend/backlog.md`.

---

## Reporting back

After every phase, single-screen status:

- What got done
- What the playbook now codifies
- Which sub-agents did the work
- Next phase's first three sub-agent tasks
- Decisions you need from me

Terse. I will read playbook + diffs if I want detail.

---

## Start now

Begin Phase 0. Read all the docs. Write `/frontend/plan.md`. Show me. Do not write code or playbook files until I approve.
