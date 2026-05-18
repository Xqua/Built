# Built v0.1 Frontend — The Goal

This is the target you are building toward. Every phase, every sub-agent task, every playbook decision is justified by whether it gets us closer to this demo landing in a stranger's hands.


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


## The demo

A friend opens `built.club` on their phone. They have never heard of Built. They are a FreeCAD user who is mildly tired of Thingiverse.

**Step 1 — Land.** The homepage loads in under 2 seconds. They see real models from real makers — trending FCStd designs with rendered thumbnails, recent builds with photos, a clear one-liner explaining what Built is. No marketing fluff. They scroll. They click into a parametric L-bracket that looks useful.

**Step 2 — Browse.** The model page loads server-side, looks polished, shows the maker's name and avatar, the license badge, the parameters, the build count, the lineage. The 3D viewer renders the FCStd directly in the browser. They orbit, zoom, inspect. They notice the model has 12 builds with photos and 3 remixes. They click a remix and the lineage is visible both ways.

**Step 3 — Sign up.** They tap Sign In. GitHub OAuth, one tap, they're in. Username inferred from GitHub, editable. No email confirmation, no captcha gauntlet. Profile is empty but functional.

**Step 4 — Publish.** They drag one of their own FCStd files onto the publish page. Thumbnail auto-renders. Filename becomes the default title. They write a one-line description, pick CC-BY-SA from the license dropdown, add two tags. Tap Publish. The model appears on their profile within seconds, with a clean URL they can share.

**Step 5 — Share.** They copy the URL and paste it in their group chat. The Open Graph card renders correctly with a thumbnail. Their friend opens it on desktop, the 3D viewer works there too, no signin required to view.

**Step 6 — Social.** They open the maker of the original bracket from Step 2 and tap Follow. They go to their home timeline. They see the maker's recent activity. They tap Built on the bracket they printed last week, upload a photo, type a sentence, post. The build appears on both their profile and the original model's page. The maker on the other instance gets a notification.

**Step 7 — Remix.** They tap Remix on a model they want to modify. The UI guides them to upload their modified FCStd. They publish. The lineage link appears on both versions instantly. Their remix is now discoverable in the search alongside the original.

**Step 8 — Federation invisible.** Throughout all of this, they have not seen the word "instance," "federation," "ActivityPub," or "IPFS" once. The site feels like a normal modern maker community.

## The quality bar

- Mobile first 
- Lighthouse 95+ on SEO, Accessibility, Best Practices, Performance for every public page
- LCP < 2s, CLS < 0.05, initial JS bundle < 150KB
- 100% of public pages server-rendered with correct Open Graph and JSON-LD
- WCAG AA verified by axe-core in CI and a manual screen-reader pass
- 100%+ component coverage, full E2E coverage of the eight steps above
- The eight-step demo runs end-to-end on a stranger's first visit with zero handholding
- Dark mode works everywhere
- Every backend interaction goes through the typed SDK
- Mastodon bridge still works: posting on Built renders correctly in any Mastodon timeline

When a stranger runs the eight steps without help, frontend v0.1 is done. Built is launchable.

## Timeline

90 days. Ship quietly to the FreeCAD community first, broader announcement when traction is visible.

When in doubt: does this get the stranger's first visit working better, or does it delay launch? Choose accordingly.
