# Built — v0.1 Plan

*Current state: Phases 1–3 of the original plan are complete. The backend is running,
the frontend is built, and the seven-step federation demo works locally. This document
replaces the original plan with a forward-looking work plan grounded in the spec,
the gap analysis, and what actually exists in the codebase today.*

---

## Where we are

### What is built and working

| Layer | Status |
|---|---|
| Playbook (`/playbook/00–04, 10, 11`) | ✅ Complete |
| Domain + application layers (4-layer arch) | ✅ Complete |
| DB schema: ActorORM, ModelORM, ModelVersionORM, BuildORM, PinORM, MirrorORM, FollowORM, TagORM, InboxItemORM, DeliveryQueueORM, BlockORM, DefederationORM | ✅ Complete |
| ActivityPub send/receive with HTTP Signatures | ✅ Complete |
| IPFS via kubo sidecar | ✅ Complete |
| WebFinger, NodeInfo, host-meta | ✅ Complete |
| `GET/POST /users/{username}` (actor + inbox) | ✅ Complete |
| `GET /users/{username}/outbox/followers/following/pinned/built` | ✅ Complete |
| `POST /users/{username}/follow` (follow + federation) | ✅ Complete |
| `GET/POST /users/{username}/{slug}` (model + publish) | ✅ Complete |
| `GET /users/{username}/{slug}/v/{n}` (version) | ✅ Complete |
| `GET /users/{username}/{slug}/versions` | ✅ Complete |
| `GET /users/{username}/{slug}/builds` (with photo_url) | ✅ Complete |
| `POST /users/{username}/{slug}/built` | ✅ Complete |
| `POST /users/{username}/{slug}/pin` | ✅ Complete |
| `POST /users/{username}/{slug}/remix` | ✅ Complete |
| `GET /search` (format/license/instance filters) | ✅ Complete |
| `POST /auth/signup`, `POST /auth/login` | ✅ Complete |
| Delivery queue + retry/backoff (ARQ + Redis) | ✅ Complete |
| Moderation (block/defederate) | ✅ Complete |
| Frontend: Next.js, all pages, design system | ✅ Complete |
| TypeScript SDK (`@built/client`) | ✅ Complete |

### What is stubbed or missing

PersonREST returns hardcoded `0` for all counts. No timeline endpoints. No notifications. No actor profile writes. No onboarding endpoint. No comments. No drafts. No data export. No account deletion. Search lacks `has_builds`, `has_remixes`, `parametric` filters. No lineage endpoint. No files endpoint. No follow suggestions. No trending tags. NodeInfo usage stats are hardcoded.

These are the only things standing between us and a complete v0.1. This plan addresses all of them.

---

## The v0.1 definition

From the spec (§6) and the philosophy doc, v0.1 ships when:

1. The seven-step federation demo passes on two isolated instances
2. The stranger demo passes: land → browse → view model → sign up → publish → share URL, in under 5 minutes
3. Every person in the "success looks like" section (FreeCAD designer, Thingiverse hobbyist, Mastodon refugee) gets a working experience
4. Mastodon users can follow Built actors and see their posts naturally
5. The spec doc v0.1 is published

---

## Milestone map

```
Now ──── M1: Counts ──── M2: Feeds ──── M3: Notifications ──── M4: Writes ──── M5: Search+ ──── M6: Content ──── v0.1
          1 week          2 weeks         2 weeks                 1 week          1 week           2 weeks
```

Total: ~9 weeks from now to v0.1 ship.

---

## M1 — Fix the numbers (1 week)

*The profile page shows all-zeros. This is the most visible bug. Fix it first.*

### M1.1 — PersonREST live counts + `is_following`

**Files:** `interface/api/actors.py`, `interface/schemas/actors.py`

Replace the hardcoded `model_count=0`, `follower_count=0`, etc. in `get_actor` with a
single CTE that queries all five counts in one round-trip:

```sql
WITH counts AS (
  SELECT
    (SELECT COUNT(*) FROM models WHERE author_id = :actor_id AND deleted_at IS NULL)
      AS model_count,
    (SELECT COUNT(*) FROM builds WHERE builder_id = :actor_id)
      AS build_count,
    (SELECT COUNT(*) FROM models
     WHERE author_id = :actor_id AND derived_from_url IS NOT NULL AND deleted_at IS NULL)
      AS remix_count,
    (SELECT COUNT(*) FROM follows WHERE following_id = :actor_id)
      AS follower_count,
    (SELECT COUNT(*) FROM follows WHERE follower_id = :actor_id)
      AS following_count
)
SELECT * FROM counts
```

Add to `PersonREST` schema:

```python
build_count: int = 0
remix_count: int = 0
is_following: bool | None = None   # null when unauthenticated
```

`is_following` is computed when a session token is present:
`SELECT 1 FROM follows WHERE follower_id = current_actor_id AND following_id = target_actor_id LIMIT 1`.

This eliminates the frontend stubs for `/users/{username}/following-status` entirely.
The frontend `client.tsx` already reads `actor.is_following` — it just gets `null` now
instead of `false`.

**No migration needed.**

### M1.2 — Fix NodeInfo usage stats

**File:** `interface/api/wellknown.py`

Replace hardcoded zeros with live queries:
- `users.total` → `COUNT(*) FROM actors WHERE is_local = true`
- `localPosts` → `COUNT(*) FROM model_versions JOIN models ON ... WHERE actors.is_local = true`
- `localComments` → `0` until M6.1 ships (accurate then)
- Add `federation.peerCount` → `COUNT(DISTINCT domain) FROM actors WHERE is_local = false`

**No migration needed.**

---

## M2 — Feeds (2 weeks)

*Timeline and discovery surfaces. The spec lists home/local/federated timelines and trending as v0.1 scope.*

### M2.1 — Audit + fix remote model hydration

**File:** `application/federation/receive.py`

Prerequisite for M2.3 and M2.4. Confirm the `Create` activity handler:

1. Receives a `Create(Model)` from a remote actor
2. Creates/upserts an `ActorORM` row for the remote actor (`is_local = False`)
3. Creates a `ModelORM` + `ModelVersionORM` row with the remote model's metadata

If hydration is incomplete, add it now. Pattern mirrors `create_model`
(`interface/api/models.py`) but skips the IPFS upload — the CID comes from the
AP object's `mainFile.href` field. The `contentHash` from the AP object goes into
`ModelVersionORM.content_hash`.

This is not new surface area — it is making existing surface area correct.

### M2.2 — `GET /builds/recent`

**New file:** `interface/api/feeds.py` (new router, registered in `app.py`)

```python
GET /builds/recent
  Auth: none
  Query params:
    has_photo: bool = False
    page_size: int = 20, cursor: str | None = None
  Response:
    { builds: [BuildFeedItem], next_cursor: str | None }

BuildFeedItem:
  id: str
  actor_username: str
  actor_display_name: str
  model_slug: str
  model_title: str
  photo_url: str | None
  notes: str | None
  machine: str | None
  material: str | None
  created_at: datetime
```

SQL: `BuildORM JOIN ModelVersionORM JOIN ModelORM JOIN ActorORM ORDER BY builds.created_at DESC`.
With `has_photo=True`: add `WHERE builds.photo_cid IS NOT NULL`.

`photo_url` = `f"{settings.base_url}/ipfs/{photo_cid}"`.

**No migration needed.**

**Frontend unblocked:** Landing page "From the workbench" gallery.

### M2.3 — `GET /timeline/home`

**File:** `interface/api/feeds.py`

```python
GET /timeline/home
  Auth: Session required
  Query params: page_size: int = 20, cursor: str | None = None
  Response: { items: [TimelineItem], next_cursor: str | None }

TimelineItem:
  type: Literal["model", "build"]
  actor_username: str
  actor_display_name: str
  actor_avatar_url: str | None
  # model items:
  model_slug: str | None
  model_title: str | None
  model_format: str | None
  model_thumbnail_url: str | None
  model_license: str | None
  # build items:
  build_photo_url: str | None
  build_notes: str | None
  build_machine: str | None
  build_material: str | None
  published_at: datetime
```

Query: UNION ALL of:
- `ModelVersionORM JOIN ModelORM JOIN ActorORM WHERE models.author_id IN (SELECT following_id FROM follows WHERE follower_id = current_actor_id)`
- `BuildORM JOIN ActorORM WHERE builds.builder_id IN (SELECT following_id FROM follows WHERE follower_id = current_actor_id)`

ORDER BY `published_at DESC`, cursor-paginated on `(published_at, id)`.

**Depends on M2.1.** Follows from remote actors will produce remote model rows once M2.1 is complete.

**Frontend unblocked:** Timeline home tab feeds real data. Update `lib/queries/actors.ts` `useTimeline` to call `/timeline/home`.

### M2.4 — `GET /timeline/local` + `GET /timeline/federated`

**File:** `interface/api/feeds.py`

Same shape as M2.3. No auth required.

- **Local:** filter `WHERE actors.is_local = true`
- **Federated:** no filter — all known model versions and builds

Both use the same `TimelineItem` envelope. **Depends on M2.1.**

### M2.5 — `GET /suggestions/follow`

**File:** `interface/api/feeds.py`

```python
GET /suggestions/follow
  Auth: optional (excluded from suggestions if authed)
  Query params:
    intent: str | None = None   # "design" | "build" | "watch"
    limit: int = 10
  Response: { suggestions: [FollowSuggestion] }

FollowSuggestion:
  username: str
  display_name: str
  avatar_url: str | None
  bio: str | None
  model_count: int
  build_count: int
```

Query: local actors ordered by `model_count DESC`, excluding the requesting user
(if authed) and actors they already follow. With `?intent=design`: join to `TagORM`
to surface actors whose models share tags matching the intent string.

For v0.1 this is good enough — no ML, just popularity + tag affinity.

**No migration needed.**

**Frontend unblocked:** Onboarding step 3 (follow suggestions), timeline right rail.

### M2.6 — `GET /tags/trending`

**File:** `interface/api/feeds.py`

```python
GET /tags/trending
  Auth: none
  Query params:
    window: Literal["7d", "30d"] = "7d"
    limit: int = 10
  Response: { tags: [TrendingTag] }

TrendingTag:
  name: str
  model_count: int
```

SQL: count of distinct models tagged with each name where `models.created_at > NOW() - INTERVAL :window`.

**No migration needed.**

**Frontend unblocked:** Timeline right rail trending tags.

---

## M3 — Notifications (2 weeks)

*The spec lists notifications as v0.1 scope. This is the largest milestone: new table + inbox handler changes + REST surface.*

### M3.1 — Migration: `notifications` table

**Migration name:** `0004_notifications`

```python
class NotificationORM(Base):
    __tablename__ = "notifications"

    id: Mapped[str] = mapped_column(String, primary_key=True)  # UUID
    recipient_actor_id: Mapped[str] = mapped_column(
        String, ForeignKey("actors.id", ondelete="CASCADE"), nullable=False
    )
    type: Mapped[str] = mapped_column(String(20), nullable=False)
    # "follow" | "pin" | "build" | "remix" | "mention" | "comment"
    from_actor_id: Mapped[str | None] = mapped_column(
        String, ForeignKey("actors.id"), nullable=True
    )
    object_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (
        Index("ix_notifications_recipient_created", "recipient_actor_id", "created_at"),
        Index("ix_notifications_recipient_unread", "recipient_actor_id", "read_at"),
    )
```

### M3.2 — Write notifications from inbox handler

**File:** `infrastructure/federation/inbox.py` (the actual processor, not the service wrapper)

After each activity is processed successfully, write a `NotificationORM` row for each
affected local actor:

| Incoming activity | Notification type | Recipient |
|---|---|---|
| `Follow` targeting local actor | `follow` | the followed actor |
| `Like` / `Pin` targeting local model | `pin` | model's author |
| `Create(Build)` with `inReplyTo` local model | `build` | model's author |
| `Announce` of local model | `remix` | model's author |
| `Create(Note)` with `inReplyTo` local model URI | `mention` | model's author (M6.1 completes this) |

Write in the same transaction as the activity processing — if the activity write
rolls back, the notification write rolls back too.

Write a `NotificationRepository` in `infrastructure/db/repositories/` that the inbox
processor uses. Don't write SQL directly in the inbox processor.

### M3.3 — Write notifications from local actions

**Files:** `interface/api/models.py`, `interface/api/actors.py`

When a local actor performs a pin or build on a local model, also write a notification
for the model's author (if author != actor):

- `POST /users/{username}/{slug}/pin` → notification type `pin` for model author
- `POST /users/{username}/{slug}/built` → notification type `build` for model author
- `POST /users/{username}/follow` → notification type `follow` for the followed actor

### M3.4 — `GET /notifications`, `POST /notifications/mark-read`

**New file:** `interface/api/notifications.py`

```python
GET /notifications
  Auth: Session required
  Query params:
    type: str | None = None  # filter by type
    unread_only: bool = False
    page_size: int = 30
    cursor: str | None = None
  Response:
    { notifications: [NotificationItem], unread_count: int, next_cursor: str | None }

NotificationItem:
  id: str
  type: str
  from_actor_username: str | None
  from_actor_display_name: str | None
  from_actor_avatar_url: str | None
  object_url: str | None
  read: bool
  created_at: datetime

POST /notifications/mark-read
  Auth: Session required
  Body: { notification_ids: list[str] } | { all: bool }
  Response: { updated: int }
```

Register in `app.py`.

---

## M4 — Actor writes + onboarding (1 week)

*Profile edit, settings storage, and the onboarding endpoint. Required for the stranger demo.*

### M4.1 — Migration: actor settings + intent

**Migration name:** `0005_actor_settings`

```python
# Add to ActorORM:
intent: Mapped[str | None] = mapped_column(String(50), nullable=True)
# "design" | "build" | "watch"

settings_json: Mapped[str | None] = mapped_column(Text, nullable=True)
# JSON: { privacy: {...}, notification_prefs: {...} }
```

### M4.2 — `PUT /users/{username}` — profile update

**File:** `interface/api/actors.py`

```python
PUT /users/{username}
  Auth: Session required (own actor only)
  Body: { display_name: str, bio: str | None, avatar_url: str | None }
  Response: PersonREST (updated)
```

Writes to `ActorORM`. After writing, emits an `Update(Person)` AP activity to all
followers via `FederationSendService`. The `Update` activity carries the updated
actor JSON-LD — Mastodon displays the new display name, bio, and avatar.

### M4.3 — `GET /users/{username}/settings`, `PUT /users/{username}/privacy`, `PUT /users/{username}/notification-prefs`

**File:** `interface/api/actors.py`

```python
GET /users/{username}/settings
  Auth: Session required (own actor only)
  Response: {
    display_name: str, bio: str | None, avatar_url: str | None,
    intent: str | None,
    privacy: { public_profile: bool, appear_in_suggestions: bool, allow_remote_follows: bool },
    notification_prefs: { follow: bool, pin: bool, build: bool, remix: bool,
                          mention: bool, pin_milestones: bool }
  }

PUT /users/{username}/privacy
  Auth: Session required (own actor only)
  Body: { public_profile: bool, appear_in_suggestions: bool, allow_remote_follows: bool }
  Response: { status: "ok" }

PUT /users/{username}/notification-prefs
  Auth: Session required (own actor only)
  Body: { follow: bool, pin: bool, build: bool, remix: bool, mention: bool, pin_milestones: bool }
  Response: { status: "ok" }
```

Privacy and notification prefs are stored as JSON in `settings_json`. The `GET`
endpoint returns defaults (all true) when `settings_json` is null.

### M4.4 — `POST /auth/onboarding`

**File:** `interface/api/auth.py`

```python
POST /auth/onboarding
  Auth: Session required
  Body: {
    intent: str,                    # "design" | "build" | "watch"
    display_name: str,
    bio: str | None,
    follow_actor_urls: list[str]    # AP URIs to follow
  }
  Response: { status: "ok" }
```

In a single transaction:
1. Update `ActorORM.display_name`, `ActorORM.bio`, `ActorORM.intent`
2. For each URL in `follow_actor_urls`: enqueue a Follow activity via
   `FederationSendService` (existing). Don't wait for delivery.

Emit `Update(Person)` AP activity after the profile write (same as M4.2).

---

## M5 — Search improvements (1 week)

*Three missing filters the spec explicitly calls for (parametric, has-builds, printability-filter).*

### M5.1 — Migration: `is_parametric` flag

**Migration name:** `0006_model_is_parametric`

```python
# Add to ModelORM:
is_parametric: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
```

Populate during `create_model` when the `parameters` field in the form data is
non-empty. The publish form's `Field "Parametric model"` toggle maps to this.
A future ARQ task can backfill via FCStd inspection (see M7.5).

### M5.2 — Add `has_builds`, `has_remixes`, `parametric` to `GET /search`

**File:** `interface/api/search.py`

Add three boolean query params:

```python
has_builds: bool = False
has_remixes: bool = False
parametric: bool = False
```

WHERE clauses:

```sql
-- has_builds
AND EXISTS (
  SELECT 1 FROM builds b
  JOIN model_versions mv ON b.model_version_id = mv.id
  WHERE mv.model_id = models.id
)

-- has_remixes
AND EXISTS (
  SELECT 1 FROM models child
  JOIN model_versions cv ON cv.model_id = child.id
  WHERE cv.derived_from_url LIKE '%' || models.id || '%'
)

-- parametric
AND models.is_parametric = true
```

Add corresponding filter UI to the frontend search sidebar (`app/(public)/search/client.tsx`)
— the `FilterToggle` components are already rendered but currently stub.

---

## M6 — Content depth (2 weeks)

*Comments, lineage, files list, drafts. These complete the model page and give Built meaningful depth over Thingiverse.*

### M6.1 — Comments: migration + endpoints

**Migration name:** `0007_comments`

```python
class CommentORM(Base):
    __tablename__ = "comments"

    id: Mapped[str] = mapped_column(String, primary_key=True)  # AP Note URI
    model_id: Mapped[str] = mapped_column(
        String, ForeignKey("models.id", ondelete="CASCADE"), nullable=False
    )
    author_id: Mapped[str] = mapped_column(
        String, ForeignKey("actors.id"), nullable=False
    )
    content_html: Mapped[str] = mapped_column(Text, nullable=False)
    in_reply_to_comment_id: Mapped[str | None] = mapped_column(
        String, ForeignKey("comments.id"), nullable=True
    )
    published_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        Index("ix_comments_model_published", "model_id", "published_at"),
    )
```

**Inbox handler update** (`infrastructure/federation/inbox.py`):

When a `Create(Note)` arrives with `inReplyTo` matching a local model URI:
1. Write a `CommentORM` row.
2. Write a `NotificationORM` row of type `mention` for the model's author.

This is how Mastodon replies to a model post land as comments. It works
automatically because Built model posts are AP Notes with the model URI as `id`.

**New endpoints in `interface/api/models.py`:**

```python
GET /users/{username}/{slug}/comments
  Auth: none
  Query params: page_size: int = 30, cursor: str | None = None
  Response: { comments: [CommentItem], total: int, next_cursor: str | None }

CommentItem:
  id: str
  author_username: str
  author_display_name: str
  author_avatar_url: str | None
  content_html: str
  in_reply_to_id: str | None
  published_at: datetime
  is_remote: bool

POST /users/{username}/{slug}/comments
  Auth: Session required
  Body: { content: str (Markdown), in_reply_to_id: str | None }
  Response: CommentItem
```

`POST` renders Markdown to HTML (use `mistune` or `bleach`), writes `CommentORM`,
emits a `Create(Note)` AP activity with `inReplyTo` set to the model URI
(+ parent comment URI if it's a reply). Mastodon users see this as a reply thread.

### M6.2 — Lineage: `GET /users/{username}/{slug}/lineage`

**File:** `interface/api/models.py`

```python
GET /users/{username}/{slug}/lineage
  Auth: none
  Response: { ancestors: [LineageNode], descendants: [LineageNode] }

LineageNode:
  url: str
  name: str
  author_username: str
  author_display_name: str
  thumbnail_url: str | None
  version: int
  depth: int   # 0 = direct parent/child, 1 = grandparent/grandchild, etc.
```

Uses a recursive Postgres CTE. Depth-limited to 5 levels. The `derived_from_url`
column on `ModelVersionORM` is the lineage FK. For remote ancestors, the URL may
not resolve to a local `ModelVersionORM` — in that case return the URL only,
with name/author null (the frontend `CardModelLineageNode` handles this gracefully).

```sql
WITH RECURSIVE ancestors AS (
  -- anchor: this model's parent
  SELECT mv.derived_from_url AS url, 0 AS depth
  FROM model_versions mv
  JOIN models m ON mv.model_id = m.id
  JOIN actors a ON m.author_id = a.id
  WHERE a.username = :username AND m.slug = :slug
    AND mv.version_number = (SELECT MAX(v2.version_number)
                              FROM model_versions v2 WHERE v2.model_id = m.id)
    AND mv.derived_from_url IS NOT NULL
  UNION ALL
  -- recursive: walk up
  SELECT mv2.derived_from_url, anc.depth + 1
  FROM ancestors anc
  JOIN model_versions mv2 ON mv2.id = anc.url   -- join on version URI
  WHERE anc.depth < 5 AND mv2.derived_from_url IS NOT NULL
)
SELECT * FROM ancestors;
```

Descendants: `SELECT * FROM model_versions WHERE derived_from_url LIKE '%/{slug}%'`
joined with depth recursion — same pattern inverted.

### M6.3 — Files list: `GET /users/{username}/{slug}/files`

**File:** `interface/api/models.py`

```python
GET /users/{username}/{slug}/files
  Auth: none
  Response: { files: [ModelFile] }

ModelFile:
  name: str            # e.g. "bracket.FCStd", "bracket-v2.step"
  format: str          # "FCStd" | "STEP" | "STL" | ...
  file_url: str        # HTTPS gateway URL
  file_size: int       # bytes
  content_hash: str    # sha256:...
  version_number: int
  published_at: datetime
```

For v0.1: one entry per `ModelVersionORM` row (the source file only). STEP/STL
generation is Phase 7 (post-v0.1). Returns all versions' files grouped by version,
newest first. Enables the frontend "Files" sidebar card.

**No migration needed.**

### M6.4 — Drafts: migration + endpoints

**Migration name:** `0008_model_status`

```python
# Add to ModelORM:
status: Mapped[str] = mapped_column(
    String(20), nullable=False, default="published"
)
# "draft" | "published" | "deleted"
```

Behavior change in `POST /users/{username}/models`:
- If request body includes `status: "draft"` (new optional field), set `ModelORM.status = "draft"` and **do not emit a `Create` AP activity**.
- Default behavior (no `status` field or `status: "published"`) unchanged.

New endpoint:

```python
GET /users/{username}/drafts
  Auth: Session required (own actor only)
  Response: { drafts: [ModelSummary] }  -- same shape as search results

POST /users/{username}/{slug}/publish
  Auth: Session required (own actor only)
  Body: {}
  Response: ModelVersionREST
```

`POST .../publish` transitions `ModelORM.status` from `draft` to `published`
and emits the `Create` AP activity that was withheld at draft creation.

---

## M7 — User lifecycle (1 week)

*Account deletion and data export. The spec says "the user owns their data, always."
This was previously deferred but it belongs in v0.1 — it's what makes the philosophy
real, not just stated.*

### M7.1 — Data export: `POST /users/{username}/export`

**Migration name:** `0009_exports`

```python
class ExportJobORM(Base):
    __tablename__ = "export_jobs"

    id: Mapped[str] = mapped_column(String, primary_key=True)  # UUID
    actor_id: Mapped[str] = mapped_column(
        String, ForeignKey("actors.id", ondelete="CASCADE"), nullable=False
    )
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="pending")
    # "pending" | "processing" | "ready" | "downloaded" | "expired"
    download_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
```

**Endpoints:**

```python
POST /users/{username}/export
  Auth: Session required (own actor only)
  Body: {}
  Response: { job_id: str, status: "pending" }

GET /users/{username}/export/{job_id}
  Auth: Session required (own actor only)
  Response: { job_id, status, download_url | None, expires_at | None }

GET /users/{username}/exports
  Auth: Session required (own actor only)
  Response: { exports: [ExportJobSummary] }
```

**ARQ job** (`application/actors/export.py`):

Generate a ZIP archive containing:
- `actor.json` — full AP Person JSON-LD
- `models/` — one JSON per model with all versions' metadata
- `builds/` — all build activities
- `follows.json` — following list
- `followers.json` — followers list
- `pins.json` — pinned models
- `comments.json` — all comments authored (M6.1)

Upload ZIP to IPFS (via kubo), write `download_url` and `expires_at` (30 days)
to `ExportJobORM`. Serve via the existing `/ipfs/{cid}` gateway. Expire after 30 days
by clearing `download_url` (the CID itself remains on IPFS until unpinned).

### M7.2 — Account deletion: `DELETE /users/{username}`

**File:** `interface/api/actors.py`

```python
DELETE /users/{username}
  Auth: Session required (own actor only)
  Body: { confirm: "delete my account" }  # anti-foot-gun string
  Response: { status: "ok", message: "Account deletion queued." }
```

**What happens:**
1. Immediately: revoke all session tokens for this actor.
2. Enqueue an ARQ job (`application/actors/delete.py`).

**ARQ job:**
1. Emit a `Delete(Person)` AP activity to all followers' inboxes (federated deletion).
2. Set `ActorORM.deleted_at = now()` (soft delete — keep the record for tombstone responses).
3. Tombstone all `ModelORM` rows (`deleted_at = now()`).
4. Hard-delete: `FollowORM`, `PinORM`, `NotificationORM`, sessions.
5. The actor URI now returns `410 Gone` with a `Tombstone` AP object body.

**AP correctness:** Mastodon will remove the actor from followers' lists when it
receives the `Delete(Person)`. The tombstone ensures remote instances stop caching.

---

## M8 — AP correctness + Mastodon bridge (ongoing, gate for v0.1 ship)

*Non-negotiable per spec and philosophy doc: "Every architectural decision is checked against
the Mastodon-bridge test."*

### M8.1 — Mastodon-compatible fallback rendering audit

The spec (§2) specifies exactly how each custom object must degrade:

| Built object | Must render as |
|---|---|
| `Model` | Note with content (HTML summary), attachment (thumbnail HTTPS URL), tag (hashtags), link to canonical model URL |
| `Remix` | `Create(Note)` with `inReplyTo` parent model URI — renders as reply with attachment |
| `Built` activity | Note with photo attachment, `inReplyTo` model URI — renders as "I built this" reply with photo |
| `Pin` | `Like` — renders as a favorite |

Audit each activity type emitted by the backend. For any that don't include
the Mastodon-compatible fallback fields, add them.

The JSON-LD `attachment` field MUST use an HTTPS gateway URL (not `ipfs://`).
Mastodon does not speak IPFS. The `ipfs://` URI stays in `mainFile.href`;
the HTTPS gateway URL goes in `attachment[0].url`.

### M8.2 — Relay subscription

The spec says "one relay subscription" is v0.1 scope. Add:

```python
POST /admin/relay/subscribe
  Auth: Admin token (from settings/env)
  Body: { relay_url: str }
  Response: { status: "ok" }
```

When subscribed to a relay, the backend sends a `Follow` activity to
`relay_url/inbox`. The relay responds by sending all its known `Announce`
activities to our inbox. This populates the federated timeline (M2.4) with
content beyond what our direct follows provide.

Store the relay subscription in a `RelayORM` table (single-row for v0.1):

**Migration name:** `0010_relay`

```python
class RelayORM(Base):
    __tablename__ = "relay_subscriptions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    relay_url: Mapped[str] = mapped_column(String(500), nullable=False, unique=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="pending")
    # "pending" | "active" | "rejected"
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
```

### M8.3 — Slug redirect on rename

The spec says: "Slugs are immutable. Renames create a new URI; the old URI redirects
(HTTP 301 + ActivityPub `Move` activity to followers)."

For v0.1: enforce slug immutability on the write side (no rename endpoint). The slug
is set at publish time and cannot be changed via the REST API. Add a 422 error if a
`PUT /users/{username}/{slug}` request tries to change the slug. Document in API spec.

---

## Migration sequence

Run in order:

```
0004_notifications          ← M3.1
0005_actor_settings         ← M4.1
0006_model_is_parametric    ← M5.1
0007_comments               ← M6.1
0008_model_status           ← M6.4
0009_exports                ← M7.1
0010_relay                  ← M8.2
```

Each migration is independent and non-destructive (all new columns/tables with
defaults). They can be applied in any order, but this sequence matches the development
order and makes the most sense for review.

---

## v0.1 ship criteria

The seven-step federation demo from the original plan must pass on two isolated local
instances. Exact steps:

1. **Follow** — Actor A on instance 1 follows Actor B on instance 2. B's follower count increments. A's following count increments.
2. **Publish + federate** — B publishes a model. A's home timeline shows it. A Mastodon account following B sees it as a post with thumbnail attachment.
3. **Built activity** — A builds B's model. B receives a notification. B's model build count increments. A Mastodon account following A sees the "I built this" reply.
4. **Remix + lineage** — A publishes a remix of B's model. The lineage endpoint shows the parent-child relationship. B receives a notification.
5. **Pin + Mirror** — A pins B's model. The file is pinned on instance 1's IPFS node. B receives a notification.
6. **Mastodon bridge** — All of steps 1–5 produce correctly-rendered posts in a live Mastodon account's timeline.
7. **Cross-instance search** — A searches for B's model title from instance 1's UI. The result appears.

Additionally, the stranger demo must pass:

- New visitor lands on the home page → sees models and recent builds
- Clicks a model → sees the 3D viewer, build count, file info, comments
- Signs up via GitHub → onboarding wizard completes → lands on timeline
- Publishes a model → receives the canonical URL → shares it
- Total time: under 5 minutes

---

## Post-v0.1 (v0.2 scope — not in this plan)

- Multi-relay subscriptions
- Federated search via relay indexing
- Mirror activities (announce replicas)
- Collection objects and Collection federation
- Lineage visualization (frontend, depends on M6.2)
- Bounty / request object type
- BOM tracking, dependency graph
- Diff view between versions
- Bluesky bridge (Bridgy Fed)
- Meilisearch backend (replace Postgres FTS at scale)
- Pluggable storage (S3, GitHub, local FS)
- Instance operator dashboard
- WebTorrent acceleration

---

## SDK update gates

After each milestone that adds new endpoints, run:

```bash
python -m built.generate_openapi > openapi.json
cd sdk/typescript && npm run generate && npm run build && npm test
```

The frontend must not be updated to use new endpoints until the SDK re-generation
passes. This is the contract that keeps frontend/backend in sync.

Milestones with SDK impact: M1.1, M2.2, M2.3, M2.4, M2.5, M2.6, M3.4, M4.2,
M4.3, M4.4, M5.2, M6.1, M6.2, M6.3, M6.4, M7.1, M7.2, M8.2.

---

*Plan written 2026-05-19. Update after each milestone completes.*
