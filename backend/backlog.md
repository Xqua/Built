# Built — Backlog

Items deferred from v0.1. Nothing here is forgotten — it is explicitly out of scope until v0.1 ships.

## v0.2 targets
- Collection objects and Collection federation
- Multi-relay subscriptions
- Federated search via relay indexing
- Mirror activities (instances announcing replicas)
- Lineage visualization UI
- Bounty/request object type

## v0.3 targets  
- Bluesky bridge (Bridgy Fed)
- WebTorrent acceleration for popular files
- Additional formats: KiCad, OpenSCAD equal treatment
- Mobile-first reading experience
- Public REST API for third-party apps

## v1.0 targets
- Account migration / data portability (Move activity)
- Pluggable storage backends (S3, GitHub, local FS alternatives to IPFS)
- Meilisearch search backend (replace Postgres FTS when scale demands)
- Instance operator dashboard
- Comprehensive moderation tooling
- Backup / restore protocols
- Public protocol conformance test suite

## Open questions (resolved)
- Domain: `built.xqua.org` (subdomain of xqua.org). Demo instances: `a.built.local`, `b.built.local`.
- AP library: hand-rolled httpx + HTTP Signatures (not bovine). Revisit bovine on first federation PR.
- SDK generator: openapi-typescript 7.13.0 + openapi-fetch 0.17.0.
- Postgres FTS in v0.1. Meilisearch deferred to v1.0 targets.
- Redis as ARQ backing store: confirmed.
- Pydantic v2 permitted in domain/ for value objects only.
- text/html Accept → 406 in v0.1 (no frontend). Changes to 303 in Phase 5.
- openapi-diff tool: @openapitools/openapi-diff (pinned in CI).
- @built/client published to npm public registry. Local npm pack during dev.
- Generated SDK files (schema.d.ts, src/generated/) are gitignored.

## Spec domain note
The maker-commons-spec-v0.md uses `built.club` in all URI examples and JSON-LD contexts. 
Playbook overrides this with `built.xqua.org`. When reading spec examples, mentally substitute 
`built.xqua.org` for `built.club` and `https://built.xqua.org/ns/v1` for `https://built.club/ns/v1`.
The spec will be updated when a permanent domain is acquired.

---

## Frontend gap — prioritised work plan

*Generated 2026-05-19. Cross-references: frontend `// TODO: MISSING ENDPOINT` stubs, existing FastAPI routers (`interface/api/*.py`), `infrastructure/db/models.py`, AP spec (`docs/maker-commons-spec-v0.md`).*

### What already exists (do not rebuild)

| Endpoint | File |
|---|---|
| `GET /users/{username}` (actor profile) | `actors.py:125` |
| `POST /users/{username}/inbox` | `actors.py:205` |
| `GET /users/{username}/outbox` | `actors.py:258` |
| `GET /users/{username}/followers` | `actors.py:365` |
| `GET /users/{username}/following` | `actors.py:411` |
| `POST /users/{username}/follow` | `actors.py:442` |
| `GET /users/{username}/pinned` | `actors.py:531` |
| `GET /users/{username}/built` | `actors.py:577` |
| `GET /users/{username}/{slug}` (model detail) | `models.py:87` |
| `GET /users/{username}/{slug}/builds` (has `photo_url`) | `models.py:245` |
| `POST /users/{username}/models` | `models.py:316` |
| `POST /users/{username}/{slug}/built` | `models.py:477` |
| `POST /users/{username}/{slug}/pin` | `models.py:562` |
| `POST /users/{username}/{slug}/remix` | `models.py:664` |
| `GET /search` (format/license/instance filters) | `search.py:31` |
| `POST /auth/signup`, `POST /auth/login` | `auth.py:16,69` |
| `GET /.well-known/nodeinfo` | `wellknown.py` |

**Note:** `GET /users/{username}/{slug}/builds` already returns `photo_url` from `photo_cid`. The frontend `// TODO: MISSING ENDPOINT - GET .../builds/recent-with-photos` comment is misleading — the existing endpoint already satisfies it. This is a **frontend fix**, not a backend gap: update `client.tsx` to call the existing `/builds` endpoint directly.

---

### Phase A — Unlock the demo (P1)

Seven items. Once all are done, the stranger demo works end-to-end: visitor lands → browses → views model/profile → signs up → publishes → has a timeline and notifications.

---

#### A1. Fix `PersonREST` — inline real counts + `is_following` field

**Files:** `interface/api/actors.py:163`, `interface/schemas/actors.py:38`

In `get_actor`, before constructing `PersonREST`, run a single CTE that computes five counts from the DB:
- `model_count` — `models WHERE author_id = actor_id`
- `build_count` — `builds WHERE builder_id = actor_id`
- `remix_count` — `models WHERE author_id = actor_id AND derived_from_url IS NOT NULL`
- `follower_count` — `follows WHERE following_id = actor_id`
- `following_count` — `follows WHERE follower_id = actor_id`

Add `build_count: int` and `remix_count: int` to `PersonREST` schema.

Add `is_following: bool | None` — `null` when unauthenticated, computed from `FollowORM` when a session token is present. This eliminates the frontend `// TODO: MISSING ENDPOINT - GET /users/{username}/following-status` stub entirely — the follow button reads `actor.is_following` from the response.

No schema migration needed.

**Frontend unblocked:** Profile page sidebar stats (build/remix counts), follow button state.

---

#### A2. `GET /builds/recent` — instance-wide recent builds feed

**New file:** `interface/api/feeds.py` (new router, register in `app.py`)

```python
GET /builds/recent
Query params: has_photo: bool = False, page_size: int = 20, cursor: str | None = None
Auth: none
```

SQL: `BuildORM JOIN ModelVersionORM JOIN ModelORM ORDER BY builds.created_at DESC LIMIT page_size`.
With `?has_photo=true`: add `WHERE builds.photo_cid IS NOT NULL`.

Response: `{ builds: [{ id, actor_username, model_slug, photo_url, notes, machine, material, created_at }], next_cursor }`.
`photo_url` = `f"{base_url}/ipfs/{photo_cid}"` (same pattern as existing `/builds` endpoint).

No schema migration needed.

**Frontend unblocked:** Landing page "From the workbench" gallery.

---

#### A3. `GET /timeline/home` — authenticated following feed

**File:** `interface/api/feeds.py`

```python
GET /timeline/home
Auth: Session required
Query params: page_size: int = 20, cursor: str | None = None
```

Query: UNION of `ModelVersionORM` rows (model creates/updates) and `BuildORM` rows where the author/builder is in the authenticated user's follow list (`FollowORM WHERE follower_id = current_actor_id`). Order by `published_at DESC`. Cursor-paginated.

Response: `{ items: [{ type: "model"|"build", ... }], next_cursor }`. Each item includes actor info, model name/slug, thumbnail URL.

**Depends on:** A6 (remote model hydration confirmed working).

**Frontend unblocked:** Home timeline feed. Update frontend `useTimeline` hook (`lib/queries/actors.ts`) to call `/timeline/home` instead of `getOutbox`.

---

#### A4. `POST /auth/onboarding` — complete onboarding in one call

**File:** `interface/api/auth.py`

**Migration:** Add `intent VARCHAR(50) NULL` to `ActorORM` (Alembic: `add_actor_intent`).

```python
POST /auth/onboarding
Auth: Session required
Body: { intent: str, display_name: str, bio: str, follow_actor_urls: list[str] }
```

In a single transaction:
1. Update `ActorORM.display_name`, `.bio`, `.intent` for the authenticated actor.
2. For each URL in `follow_actor_urls`, enqueue a Follow activity via existing `FederationSendService`.

Returns `{ status: "ok" }`. Follow delivery is async — don't wait for it.

**Frontend unblocked:** Onboarding wizard step 3 "Open my timeline" button.

---

#### A5. `GET /notifications` + `NotificationORM` table

**Files:** `infrastructure/db/models.py`, `application/federation/receive.py`, new `interface/api/notifications.py`

**Migration:** New `notifications` table (`add_notifications`):
```sql
id UUID PRIMARY KEY,
recipient_actor_id UUID NOT NULL REFERENCES actors(id) ON DELETE CASCADE,
type VARCHAR(20) NOT NULL,  -- 'follow' | 'pin' | 'build' | 'remix' | 'mention'
from_actor_id UUID REFERENCES actors(id),
object_url TEXT,
read_at TIMESTAMP NULL,
created_at TIMESTAMP NOT NULL DEFAULT now()
```

**Inbox handler changes** (`application/federation/receive.py`): after processing each activity type that targets a local actor, write a `NotificationORM` row:
- `Follow` → type `follow`
- `Like`/`Pin` → type `pin`
- `Create(Build)` directed at a local model → type `build`
- `Create` with `inReplyTo` pointing at local model → type `mention` (for now; full comments = Phase C)
- `Announce` of local model → type `remix`

**Endpoints:**
```python
GET /notifications         # paginated, Session auth
  → { notifications: [...], unread_count: int, next_cursor: str | None }

POST /notifications/mark-read  # Session auth
  Body: { notification_ids: list[str] } | { all: bool }
  → { updated: int }
```

**Frontend unblocked:** Notifications page renders real data; unread count in nav.

---

#### A6. Audit + fix remote model hydration in inbox handler

**File:** `application/federation/receive.py`

Confirm that when a `Create(Model)` or `Create(ModelVersion)` activity arrives from a remote actor, the handler:
1. Creates/updates a local `ActorORM` row for the remote actor (if not already cached).
2. Creates a `ModelORM` + `ModelVersionORM` row for the remote model.
3. Sets `is_local = False` on the `ActorORM` row.

If this hydration is missing or partial, implement it. This is a correctness prerequisite for `/timeline/local`, `/timeline/federated`, and remote profile pages.

Grep for: `application/federation/receive.py` and check the `Create` activity handler branch. If no model materialisation exists, add it following the same pattern used in `create_model` (`interface/api/models.py:316`), but without the IPFS upload step (CID comes from the AP object's `url` field).

---

### Phase B — Complete the social layer (P2)

---

#### B1. `GET /timeline/local` and `GET /timeline/federated`

**File:** `interface/api/feeds.py`

No auth required.

- **Local:** `ModelVersionORM JOIN ModelORM JOIN ActorORM WHERE actors.is_local = true ORDER BY published_at DESC`
- **Federated:** Same query without the `is_local` filter — all known models

Same cursor-paginated `{ items: [...], next_cursor }` envelope as A3. **Depends on A6.**

---

#### B2. `GET /suggestions/follow`

**File:** `interface/api/feeds.py`

```python
GET /suggestions/follow
Auth: optional
Query params: intent: str | None = None, limit: int = 10
```

Query: local actors ordered by `model_count DESC`, excluding the requesting user (if authed) and actors they already follow. With `?intent=`: join to `TagORM` where `tag.name ILIKE intent` to surface actors with matching models.

Response: `{ suggestions: [{ username, display_name, avatar_url, model_count, bio }] }`.

---

#### B3. `GET /tags/trending`

**File:** `interface/api/feeds.py`

```python
GET /tags/trending
Auth: none
Query params: window: Literal["7d","30d"] = "7d", limit: int = 10
```

SQL: count models per tag where `models.created_at > NOW() - INTERVAL :window`. Group by tag name, order by count DESC.

Response: `{ tags: [{ name, model_count }] }`.

---

#### B4. Profile write endpoints + settings storage

**Files:** `infrastructure/db/models.py`, `interface/api/actors.py`

**Migration:** Add `settings_json TEXT NULL` column to `ActorORM` (or `JSONB`). Migration: `add_actor_settings`.

**Endpoints:**

```python
PUT /users/{username}          # update display_name, bio, avatar_url — Session auth, own actor
GET /users/{username}/settings # returns profile + settings JSON — Session auth, own actor
PUT /users/{username}/privacy  # merge into settings_json — Session auth
PUT /users/{username}/notification-prefs  # merge into settings_json — Session auth
```

`PUT /users/{username}` must emit an `Update(Person)` AP activity to all followers after writing to the DB. Use the existing `FederationSendService`.

---

#### B5. Search filter additions: `has_builds`, `has_remixes`, `parametric`

**Files:** `interface/api/search.py`, `infrastructure/db/models.py`

1. Add `has_builds: bool = False` to `GET /search`. WHERE clause: `EXISTS (SELECT 1 FROM builds b JOIN model_versions mv ON b.model_version_id = mv.id WHERE mv.model_id = models.id)`.
2. Add `has_remixes: bool = False` to `GET /search`. WHERE clause: `EXISTS (SELECT 1 FROM models c WHERE c.derived_from_url LIKE '%' || models.id || '%')`.
3. Add `is_parametric BOOLEAN NOT NULL DEFAULT FALSE` column to `ModelORM` (Alembic: `add_model_is_parametric`). Populate during `create_model` when a `parametric: bool` form field is submitted. Add `parametric: bool = False` to `GET /search`.

---

#### B6. `GET /users/{username}/{slug}/files`

**File:** `interface/api/models.py`

New endpoint alongside existing model routes. For v0.1: return the `mainFile` from each version.

Response: `{ files: [{ name, format, file_url, file_size, content_hash, version_number, published_at }] }`. No new DB tables. Derives file info from `ModelVersionORM.ipfs_cid`, `media_type`, `file_size`, `content_hash`.

---

#### B7. `GET /users/{username}/{slug}/lineage`

**File:** `interface/api/models.py`

```python
GET /users/{username}/{slug}/lineage
Auth: none
```

Recursive Postgres CTE over `ModelVersionORM.derived_from_url`:
- Ancestors: walk `derived_from_url` upward until no parent or depth = 5.
- Descendants: `WHERE derived_from_url LIKE '%/{username}/{slug}%'`, recurse.

Response: `{ ancestors: LineageNode[], descendants: LineageNode[] }` where `LineageNode = { url, name, author_username, thumbnail_url, version }`.

---

#### B8. Fix NodeInfo usage stats

**File:** `interface/api/wellknown.py`

Replace any hardcoded zeros in the NodeInfo `usage` object with live DB queries:
- `users.total` → `COUNT(*) FROM actors WHERE is_local = true`
- `localPosts` → `COUNT(*) FROM model_versions JOIN models ON ... WHERE actors.is_local = true`
- Add `federation.peers_count` → `COUNT(DISTINCT domain) FROM actors WHERE is_local = false`

---

### Phase C — Full feature set (P3, deferred to v1.0)

---

#### C1. Comments — `GET/POST /users/{username}/{slug}/comments`

Add `CommentORM` table (`id, model_id, author_id, content_html, in_reply_to_comment_id, published_at, source_instance`). Update inbox handler to materialise inbound `Create(Note)` with `inReplyTo` targeting local models. Add read (threaded) and write (local comment) REST endpoints. Local comments emit `Create(Note)` AP activities — Mastodon renders these as reply threads.

---

#### C2. Draft models — `POST /users/{username}/drafts`

Add `status` enum column to `ModelORM` (`draft | published | deleted`; default `published` for backward compat). When `POST /users/{username}/models` is called without a file, set `status = draft` and do not emit a `Create` AP activity. Add `GET /users/{username}/drafts` (own actor only). Publish action = explicit `status = published` transition + `Create` AP activity emission.

---

#### C3. Data export — `GET/POST /users/{username}/export`

Async ZIP generation via ARQ. Serialise actor + models + builds + follows + pins + comments. Polling endpoint for job status. Consistent with existing v1.0 backlog entry.

---

#### C4. Account deletion — `DELETE /users/{username}`

Cascade delete with `Delete(Person)` AP activity delivery to all followers via the federation send queue. Consistent with existing v1.0 backlog entry.

---

#### C5. Parametric parameter extraction from FCStd files

Server-side FCStd inspection (ARQ background task post-upload) to auto-detect spreadsheet-driven parameters and set `is_parametric = true` automatically, without requiring the publisher to declare it manually. This is the "FreeCAD Python API bonus" from the spec (§3).

---

### Schema migrations — complete list

| Phase | Migration name | Table | Change |
|---|---|---|---|
| A4 | `add_actor_intent` | `actors` | Add `intent VARCHAR(50) NULL` |
| A5 | `add_notifications` | `notifications` (new) | Full table, see A5 spec above |
| B4 | `add_actor_settings` | `actors` | Add `settings_json TEXT NULL` |
| B5 | `add_model_is_parametric` | `models` | Add `is_parametric BOOLEAN NOT NULL DEFAULT FALSE` |
| C2 | `add_model_status` | `models` | Add `status VARCHAR(20) NOT NULL DEFAULT 'published'` |
| C1 | `add_comments` | `comments` (new) | Full table, see C1 spec above |

---

### Implementation order within Phase A (recommended)

1. **A1** — fix `PersonREST` counts + `is_following`: no migration, unblocks profile page immediately
2. **A6** — audit remote model hydration: must precede timeline work; may be a quick confirm or medium fix
3. **A2** — `GET /builds/recent`: ~30 lines of SQL, unblocks landing page
4. **A4** — `POST /auth/onboarding`: small migration, unblocks onboarding wizard
5. **A5** — `GET /notifications`: largest Phase A item; migration + inbox handler changes
6. **A3** — `GET /timeline/home`: depends on A6 being confirmed; implement last in Phase A

---

## NLnet funding
February 1, 2026 deadline passed. Next round TBD. Not blocking development.
Apply after v0.1 demo is working — with a working demo, not a pitch.
