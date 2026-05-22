@AGENTS.md

# Built Frontend — Session Context

## What this is
Next.js 16 + Tailwind 4 + TanStack Query frontend for Built, a federated CAD commons. Backend at `http://localhost:8001` (demo) or configured via `NEXT_PUBLIC_BUILT_API_URL`.

## Running
```bash
cd frontend
npm run dev          # dev server → http://localhost:3000
npm run build        # production build
npm test             # vitest unit tests
npx tsc --noEmit     # type check (must be 0 errors)
```

Dev server stale CSS bug: after any `globals.css` change, kill the process (`fuser -k 3000/tcp`) and restart. Turbopack hot-reload is unreliable for CSS. Verify CSS loaded:
```js
getComputedStyle(document.documentElement).getPropertyValue('--paper')
// must return "36 33% 92%", not ""
```

## Auth
Uses NextAuth v5 (GitHub OAuth + credentials). The backend has its OWN JWT system (`POST /auth/login`). `auth.ts` signs users into the backend on every GitHub OAuth callback and stores the backend JWT as `session.builtToken`. `lib/auth.ts` provides `getSessionToken()` for server components.

**Known issue**: Signup 422 — see bug list below.

## Design system
All design tokens in `app/globals.css`. CSS variable-driven, never hard-code hex or arbitrary px values.

Key utilities (defined in `@layer components`):
- `.container-page` = `mx-auto max-w-[1280px] px-8`
- `.container-wide` = `mx-auto max-w-[1320px] px-8` (search only)
- `.text-display` = 86px Newsreader normal (landing hero ONLY)
- `.text-hero` = 44px Newsreader medium (page H1, model titles)
- `.text-title` = 32px Newsreader medium (section H2)
- `.text-sidebar-h` = 28px Newsreader medium (settings, notifications)
- `.text-sub` = 22px Newsreader medium (card titles)
- Fonts: `font-serif` (Newsreader), `font-mono` (IBM Plex Mono), `font-sans` (IBM Plex Sans)
- Colors: `bg-paper` `text-ink` `border-rule` `text-ink-2` `text-ink-3` `text-steel` `bg-oxide`

Design reference files: `/tmp/direction3_bundle/built/project/*.jsx` — these are the pixel-perfect spec. When making changes use Playwright MCP at 1440px viewport + full-page screenshots + scroll screenshots (25%/50%/75%/100%) to compare.

## Architecture
```
app/                     ← Next.js App Router
  (public)/              ← No auth required
    page.tsx             ← Landing
    [username]/          ← Actor profile
    [username]/[slug]/   ← Model detail
    search/              ← Search/browse
  (auth)/                ← Session required
    timeline/            ← Home/Local/Network feed
    notifications/       ← Notifications
    settings/            ← Account settings
    publish/             ← Publish model
    onboarding/          ← First-time setup
    remix/[u]/[s]/       ← Remix a model
components/
  ui/                    ← Shadcn primitives
  layouts/               ← Nav, footer, page headers
  cards/                 ← Feature cards (models/, actors/, activity/, settings/)
  forms/                 ← Forms (models/, actors/)
  tabs/                  ← Tab sets (actors/, notifications/)
  sheets/                ← Sheets (nav/, search/)
  buttons/               ← Interactive buttons (models/, actors/)
  dialogs/               ← Dialogs (models/)
lib/
  sdk.ts                 ← ONLY file that imports @built/client
  queries/               ← TanStack Query hooks (models, actors, search, timeline, feeds, notifications, settings)
  copy.ts                ← ALL user-visible strings (no hardcoded JSX strings)
  constants.ts           ← ROUTES, MODEL_FORMATS, SPDX_COMMON, INSTANCE
  auth.ts                ← getSessionToken() server-only
```

## SDK rule
`@built/client` is ONLY imported in `lib/sdk.ts`. All other files use `@/lib/sdk`. Violation = ARCH-1 critical.

## Copy rules
- No "federation", "federated", "federate", "instance", "IPFS", "ActivityPub", "inbox", "outbox" in user-visible text (COPY-3 critical)
- No "Upload" as primary CTA — use "Add file" or "Publish" (COPY-1)
- Build counts: "X people have built this" not "X builds" (COPY-2)
- All strings through `lib/copy.ts` (no hardcoded JSX strings)

## Known bugs (as of 2026-05-20)

### 🔴 BUG-1: Signup returns 422
- **Symptom**: `POST http://localhost:8001/auth/signup` returns 422 Unprocessable Entity
- **Location**: `app/auth/signup/client.tsx` — the Zod schema requires username to match `[a-z0-9][a-z0-9_-]*[a-z0-9]` (2+ chars). The backend may have stricter validation or different field names.
- **Fix**: Check backend `POST /auth/signup` expected body shape vs what `signupActor()` in `lib/sdk.ts` sends. The backend expects `{ username, display_name, password }`.

### 🟡 BUG-2: Onboarding page UX — Continue/Back off-screen
- **Symptom**: The onboarding wizard wraps in `min-h-screen` layout but Continue/Back footer isn't pinned to the bottom of the viewport — users must scroll to reach it.
- **Location**: `app/(auth)/onboarding/client.tsx` — the footer nav div at the bottom
- **Fix**: Make the wizard a fixed-height viewport layout:
  ```tsx
  <div className="min-h-screen flex flex-col">
    <div className="flex-1 overflow-auto">...</div>
    <div className="border-t border-rule px-10 py-5 flex justify-between sticky bottom-0 bg-paper">
      {/* Back / Continue buttons */}
    </div>
  </div>
  ```

### 🟡 BUG-3: Onboarding routing confusion
- **Symptom**: Users sign up via `/auth/signup` then land on `/timeline`. There's a separate `/onboarding` page for post-signup setup. These are not connected.
- **Fix**: After successful signup in `SignUpClient`, redirect to `/onboarding` instead of `/auth/signin`. After onboarding completes, redirect to `/timeline`.

### 🟡 BUG-4: Onboarding "Follow some makers" step empty
- **Symptom**: Step 3 shows "Follow suggestions coming soon" even though actors exist in the DB.
- **Location**: `app/(auth)/onboarding/page.tsx` fetches `getSuggestionsFollow({ intent })` but the backend `/suggestions/follow` may not be returning actors correctly, OR the demo backend doesn't have the `xqua` actor indexed as a local actor.
- **Fix**: Debug `GET /suggestions/follow` response. The backend should return local actors ordered by model count DESC.

### 🟡 BUG-5: Collections page (/collections) is a 404
- **Symptom**: Nav link goes to `/collections` but no page exists.
- **Fix**: Create `app/(public)/collections/page.tsx` + `client.tsx` — either redirect to `/search?q=collections` or implement a collections browse page.

### 🟡 BUG-6: Builds page (/builds) is a 404
- **Symptom**: Nav link goes to `/builds` but no page exists.
- **Fix**: Create `app/(public)/builds/page.tsx` or redirect to `/search?q=builds`.

### 🟡 BUG-7: "I built this" dialog issues
- **Location**: `components/dialogs/models/built.tsx`
- **Symptom**: Unknown — needs investigation with Playwright.

### 🟡 BUG-8: Profile tabs missing Remixes/Collections/About
- **Symptom**: Profile shows only Models/Builds/Pinned tabs. Design shows 5 tabs.
- **Location**: `components/tabs/actors/profile.tsx` — extend with Remixes/Collections tabs when backend endpoints exist.

## Pages completed (pixel-perfect verified at 1440px)
- ✅ Landing — all sections, no diff vs design
- ✅ Search — 56px masthead, filters functional
- ✅ Model detail — right rail maker card + Follow, viewer, lineage, comments
- ✅ Actor profile — 124px avatar, 6-col stats
- ✅ Timeline — 3-col layout, all feed tabs work
- ✅ Notifications — full activity cards
- ✅ Settings — sidebar nav, profile form + preview
- ✅ Publish — dropzone left + form left, preflight + CTA right
- ✅ Onboarding — 56px H1, intent cards, stepper

## Playbook location
`frontend/playbook/` — read `11-review-checklist.md` before any code round.
