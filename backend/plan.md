# Built v0.1 — Plan

*Phase 0 artifact. Awaiting approval before Phase 1 starts.*

---

## The target

Seven-step federation demo across two isolated local instances by mid-August 2026 (90 days). Steps: Follow, Publish+federate, Built activity, Remix+lineage, Pin+Mirror, Mastodon bridge, cross-instance Search. No frontend. Curl and minimal admin UI only.

---

## Phase breakdown

| Phase | Name | Output | Gate |
|---|---|---|---|
| 0 | Planning | `plan.md` | Your approval |
| 1 | Playbook v0 | `/playbook/` files 00–04, 10, 11 | Your review + approval |
| 2 | Backend specs | Pydantic schemas, route stubs, `openapi.json`, contract tests, TS SDK | All contract tests green |
| 3 | Backend implementation | 8 bounded capabilities, full test coverage | 7-step demo passes locally |
| 4 | Hardening | Load test, key rotation, account migration, `docker compose up` in <10 min | Stranger can run it |
| 5 | Frontend | Next.js app, 3D viewer | Phase 4 signed off |

Phases 4 and 5 are defined but not planned in detail yet — details emerge from Phase 3 output.

---

## Existing playbook

`/playbook/` currently contains 9 files ported from a different project (data-cluster, multi-tenant SaaS). These are **input material**, not the Built playbook. Phase 1 sub-agents will read them for patterns worth keeping, then author the Built-specific playbook files. The old files will be archived to `/playbook/_archive/` once the new ones are in place.

---

## Phase 1 — Sub-agent task list

Eight tasks. All playbook authoring — no code.

### Task 1: `00-meta.md`
Write the playbook meta-doc. Cover: what the playbook is, how sub-agents use it (read before working, cite in summaries), the review process (every code round reviewed against `11-review-checklist.md`), how to update the playbook (deliberate separate step, never drift to match bad code), and how to handle out-of-scope work (`/backlog.md`). Reference the old playbook files as input. Return: the file + a one-paragraph summary.

### Task 2: `01-architecture.md`
Document the four-layer architecture: **domain** (pure Python, no framework, no I/O), **application** (use cases, services, orchestration), **infrastructure** (SQLAlchemy async, kubo HTTP client, httpx federation client, ARQ queue), **interface** (FastAPI routes, Pydantic schemas). Dependency rule: inward only — interface → application → domain; infrastructure implements domain ports. Justify this over alternatives. Include package layout. Read the spec's URI scheme (Appendix A) and document how it maps to the interface layer. Return: the file + one-paragraph summary + any architecture questions.

### Task 3: `02-conventions.md`
Document: Python 3.12+, `ruff` (format + lint), `mypy --strict`, Pydantic v2, async-first (all I/O is `async def`, `asyncio.sleep` never `time.sleep`), Python 3.10+ type syntax (`X | Y`, `list[X]`), no `Optional`/`List`/`Dict` from typing, full annotations on all signatures, Loguru for logging with structured kwargs, no `print()`. Pull the relevant rules from the existing playbook files (`type-hints.md`, `async-patterns.md`, `logging-conventions.md`) and adapt them for Built (drop the multi-tenant/mTLS specifics). Return: the file + summary.

### Task 4: `03-testing.md`
Document: pytest, `pytest-asyncio`, `pytest-cov` with 100% line+branch gate on domain+application, ≥90% on infrastructure. Three suites — **unit** (mocks at infrastructure boundary, no I/O), **integration** (real Postgres + real kubo via Docker Compose fixtures, `pytest-docker` or equivalent), **contract** (every endpoint asserts schema, content negotiation, error responses, idempotency). Inbox POST idempotency: same `Activity.id` twice must produce exactly one effect. Return: the file + summary + any tooling questions.

### Task 5: `04-api-design.md`
Document: REST + ActivityPub dual representation via `Accept` header content negotiation (`application/activity+json` or `application/ld+json; profile="..."` → AP JSON-LD; `application/json` → simplified REST JSON; `text/html` → future HTML). Error envelope (RFC 7807 Problem Details). Pagination via ActivityPub `OrderedCollection` + `OrderedCollectionPage` semantics (cursor-based, not offset). Idempotency for inbox POSTs keyed on `Activity.id`. HTTP Signatures required on all federated POSTs. Document every URI from Appendix A of the spec with method, auth requirement, content negotiation behaviour, and expected response shape. Return: the file + summary.

### Task 6: `10-openapi-and-sdk.md`
Research and decide the SDK toolchain. Options to evaluate: **openapi-typescript + openapi-fetch** (lean, type-safe, no codegen bloat), **orval** (adds React Query/SWR hooks, heavier), **hey-api/openapi-ts** (successor to openapi-typescript, actively maintained). Criteria: works with FastAPI's generated JSON, produces clean TypeScript types, supports content-negotiated endpoints, minimal runtime dependency. Document the chosen tool with trade-offs. Document the CI pipeline: FastAPI → `openapi.json` → diff check → SDK regen → SDK smoke tests → fail on drift. SDK lives in `/sdk/typescript`, published as `@built/client`. Breaking changes require semver bump. Return: the file + decision + summary.

### Task 7: `11-review-checklist.md`
Write the exact checklist applied to every code round by a review sub-agent. Categories: layer violations (imports pointing the wrong direction), missing type annotations, async violations (`time.sleep`, sync def doing I/O), missing tests (unit + integration required for every new capability), coverage drop (domain+application must stay at 100%), contract tests still green, OpenAPI drift (committed `openapi.json` must match generated), error handling (no silent swallows, correct exception hierarchy), logging (Loguru only, structured kwargs, correct levels), ActivityPub correctness (HTTP Signatures on outbound, signature verification on inbound, Mastodon-compat fallback rendering present). Each item: name, what to check, pass/fail criterion. Return: the file + summary.

### Task 8: Playbook review
Read all seven files above. Cross-check for internal consistency (do the layers in 01 match the test boundaries in 03? does the API design in 04 align with the URI scheme in the spec?). Report any gaps, contradictions, or missing decisions. No rewriting — report only. Return: gap list.

---

## Open questions — need answers before or during Phase 1

| # | Question | Blocks | My current lean |
|---|---|---|---|
| 1 | **Domain name** — which of `built.club`, `built.is`, `built.tools`, `built.zone`, `getbuilt.com`? | Deployment config, canonical URIs in Phase 2 | `built.club` (matches `alien.club` homelab) |
| 2 | **AP library** — `bovine` (opinionated AP framework) vs hand-rolled `httpx` + HTTP Signatures lib? | `01-architecture.md`, Phase 3 federation impl | Hand-rolled: custom vocabulary is significant, bovine conventions would fight us |
| 3 | **SDK generator** — `openapi-typescript + openapi-fetch` vs `orval` vs `hey-api`? | `10-openapi-and-sdk.md` | Task 6 sub-agent researches and decides |
| 4 | **Git repo** — should I `git init` as part of Phase 0, or do you want to do that? | Everything | Ready to init now if you say go |
| 5 | **Postgres FTS vs Meilisearch in v0.1** — spec says FTS first, Meili when needed | Phase 3 search capability | FTS only in v0.1, Meili deferred to backlog |
| 6 | **`bovine` state** — last release activity? Is it maintained? | Q2 above | Task 2 sub-agent checks before committing to hand-rolled |
| 7 | **NLnet round** — Feb 1 2026 deadline has passed. Next round? | Funding, not blocking | Note in backlog, not blocking Phase 1 |

---

## Phase 1 success criteria

- Files exist: `playbook/00-meta.md`, `01-architecture.md`, `02-conventions.md`, `03-testing.md`, `04-api-design.md`, `10-openapi-and-sdk.md`, `11-review-checklist.md`
- Old playbook files archived to `playbook/_archive/`
- SDK toolchain chosen and documented with trade-offs
- AP library decision made and documented
- Architecture layers and package layout fully specified — a sub-agent can derive the directory structure from 01 alone
- Review checklist is specific enough that pass/fail is unambiguous
- `plan.md` updated with Phase 2 sub-agent task list
- No code written

---

## Phase 2 preview (detail after Phase 1 approval)

Eight sub-agents producing schemas and route stubs:
1. Pydantic schemas — all AP objects and custom vocabulary
2. Route stubs — all URIs from spec Appendix A, mocked responses
3. Content negotiation middleware
4. Contract test suite
5. OpenAPI commit + drift check CI
6. TypeScript SDK generation + smoke tests
7. Playbook updates from Phase 2 decisions
8. Review

---

## Decisions already made (carried from design docs)

- Person actors only (no Project-as-Actor) — Mastodon bridge requires it
- IPFS via kubo sidecar — mandatory in v0.1, no pluggable storage
- Python 3.12 + FastAPI backend
- PostgreSQL — single DB, no sharding in v0.1
- ActivityPub + custom JSON-LD vocabulary (`https://built.club/ns/v1`)
- Mastodon-compat fallback rendering is non-negotiable
- No token economics, no premium gating, no centralized relay requirement
- Out of scope for v0.1: frontend, mobile, Bluesky bridge, pluggable storage, WebTorrent

---

*Awaiting your approval to start Phase 1.*
