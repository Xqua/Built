# 01 — Backend Architecture

*Canonical reference for the four-layer backend. A sub-agent must be able to derive the full
directory structure, dependency rules, and implementation constraints from this document alone.*

---

## 1. Four-layer architecture

The backend is organised into four concentric layers. Each layer has a single, well-bounded
responsibility. Layers communicate only downward — never upward, never sideways across layers.

### `domain/`

**The heart of the system.**

Contains all business concepts expressed in pure Python. No framework imports, no I/O, no
SQLAlchemy, no httpx, no Pydantic (only stdlib `dataclasses` or plain classes). Explicitly
forbidden at import time: `fastapi`, `sqlalchemy`, `httpx`, `redis`, `arq`, `pydantic` (the
validation library — typing annotations from `typing` are fine).

What lives here:

- **Entities** — `Actor`, `Model`, `ModelVersion`, `BuiltActivity`, etc. Identity-bearing
  objects with lifecycle.
- **Value objects** — `CID`, `KeyPair`, `SPDXLicense`, `ParameterSchema`, `HttpSignature`
  components. Immutable, equality by value.
- **Domain events** — `ModelPublished`, `RemixCreated`, `BuildRecorded`, `ActorFollowed`, etc.
  Raised by entities, consumed by application layer.
- **Repository interfaces** — `AbstractActorRepository`, `AbstractModelRepository`, etc.
  Abstract base classes or `typing.Protocol` classes. Declare the contract; do not implement it.
- **Domain service interfaces** — `AbstractDeliveryQueue`, `AbstractSignatureSigner`,
  `AbstractSearchPort`, etc. Same pattern: interface only.

What `domain/` must NOT do:

- Import from `application/`, `infrastructure/`, or `interface/`.
- Perform I/O of any kind (network, disk, database).
- Depend on any third-party library except `typing`, `dataclasses`, `abc`, and the stdlib.

### `application/`

**Orchestration layer. Use cases live here.**

Application service classes (one per logical use case group, e.g., `ModelPublishingService`,
`InboxHandlerService`) compose domain objects via the interfaces defined in `domain/`. The
application layer never touches infrastructure directly — it calls abstract repository methods
and abstract service methods, which infrastructure implements.

What lives here:

- Use-case classes / service classes, one module per resource group.
- Input/output data transfer objects (plain dataclasses, no Pydantic) if needed to decouple
  use-case signatures from HTTP schema.
- Orchestration of domain events: dispatch events raised by entities to registered handlers.

What `application/` must NOT do:

- Import from `infrastructure/` or `interface/`.
- Instantiate SQLAlchemy models, sessions, or any I/O client.
- Import `fastapi` or any HTTP framework symbol.
- Call `session.commit()` — transaction boundaries belong to the interface layer.

### `infrastructure/`

**Implements every abstract interface defined in `domain/`.**

Contains all I/O: database access, IPFS operations, outbound HTTP, job queues, search. Each
sub-package is a concrete adapter that satisfies one or more domain interfaces.

What lives here:

- SQLAlchemy ORM models + async session factory (`db/`).
- Alembic migration environment (`db/migrations/`).
- kubo HTTP client for IPFS add/pin/get operations (`ipfs/`).
- httpx-based ActivityPub delivery client + HTTP Signatures (Cavage draft) implementation
  (`federation/`).
- ARQ job queue — delivery queue implementation and worker entry point (`federation/`).
- Postgres full-text search adapter implementing `AbstractSearchPort` (`search/`).

What `infrastructure/` must NOT do:

- Import from `application/` or `interface/`. It depends on `domain/` only (to implement its
  interfaces and reference its entities/value objects).
- Contain business logic — no if-branches that encode domain rules. Translate, persist,
  dispatch; let `domain/` decide meaning.
- Call `session.commit()` inside repository methods — use `flush()` + `refresh()` only
  (see §5 Commit Discipline).

### `interface/`

**HTTP surface. Entry point for every external request.**

FastAPI application factory, routers, Pydantic request/response schemas, content negotiation
middleware, and the dependency injection wiring that connects all layers together.

What lives here:

- `app.py` — FastAPI app factory; registers routers and middleware.
- Routers grouped by resource (actors, models, federation, search, well-known).
- Pydantic v2 schemas for request bodies and response envelopes.
- Content negotiation middleware (returns `application/activity+json` vs `application/json`
  vs `text/html` based on `Accept` header).
- Correlation-ID middleware for structured log tracing.
- `dependencies/` — `Depends()` factory functions that wire repositories and use cases;
  the only place where infrastructure and application objects are instantiated.

What `interface/` must NOT do:

- Import from `infrastructure/` for anything other than session/client factories wired
  through `dependencies/`. Business logic must not leak into route handlers or schemas.
- Contain domain logic — no if-branches encoding business rules.
- Call `session.flush()` or `session.refresh()` directly — route handlers call
  `session.commit()` (or delegate to a commit helper in `dependencies/`); repository methods
  handle flush/refresh internally.

---

## 2. Dependency rule

```
interface/  ──→  application/  ──→  domain/  ←──  infrastructure/
```

Arrows point inward. `domain/` has no outward dependencies. `infrastructure/` and
`application/` both depend on `domain/` — `infrastructure/` implements its abstract interfaces,
`application/` calls them. `interface/` depends on `application/` only (calls use cases via
dependency injection). No layer may import from a layer that points *toward* it.

Visualised as a dependency inversion diagram:

```
┌─────────────────────────────────────────────────────────────┐
│  interface/                                                 │
│  (FastAPI routers, Pydantic schemas, DI wiring)             │
│                        │ depends on                         │
│                        ▼                                    │
│  application/                                               │
│  (use-case services, orchestration)                         │
│                        │ depends on                         │
│                        ▼                                    │
│  domain/               ◄──── infrastructure/                │
│  (entities, VOs,            (SQLAlchemy, kubo,              │
│   repository interfaces,     httpx AP client, ARQ,          │
│   domain events)             Postgres FTS adapter)          │
└─────────────────────────────────────────────────────────────┘
```

`infrastructure/` points inward to `domain/` because it implements `domain/`'s abstract
interfaces. The arrow is an *implements* arrow, not a *depends-on-business-logic* arrow.

---

## 3. Package layout

```
src/built/
│
├── domain/
│   ├── __init__.py
│   ├── actors/
│   │   ├── __init__.py
│   │   ├── actor.py               # Person entity, actor URI value object
│   │   ├── keypair.py             # KeyPair value object (public key PEM, private key PEM)
│   │   └── repository.py          # AbstractActorRepository (Protocol)
│   ├── models/
│   │   ├── __init__.py
│   │   ├── model.py               # Model entity, slug value object
│   │   ├── version.py             # ModelVersion entity, CID value object
│   │   ├── lineage.py             # RemixLink value object, lineage helpers
│   │   └── repository.py          # AbstractModelRepository (Protocol)
│   ├── activities/
│   │   ├── __init__.py
│   │   ├── types.py               # ActivityType enum (Create, Follow, Accept, Undo,
│   │   │                          #   Built, Pin, Mirror, Remix)
│   │   ├── activity.py            # Activity entity, domain events per activity type
│   │   └── repository.py          # AbstractActivityRepository (Protocol)
│   ├── federation/
│   │   ├── __init__.py
│   │   ├── delivery.py            # AbstractDeliveryQueue interface
│   │   └── signatures.py          # AbstractSignatureSigner / AbstractSignatureVerifier
│   └── search/
│       ├── __init__.py
│       └── port.py                # AbstractSearchPort interface (index, search, delete)
│
├── application/
│   ├── __init__.py
│   ├── actors/
│   │   ├── __init__.py
│   │   ├── signup.py              # ActorSignupService (create actor, generate keypair)
│   │   └── webfinger.py           # WebFingerService (resolve / respond)
│   ├── models/
│   │   ├── __init__.py
│   │   ├── publish.py             # ModelPublishingService (create, new version, retire)
│   │   └── remix.py               # RemixService (fork lineage, emit Remix activity)
│   ├── federation/
│   │   ├── __init__.py
│   │   ├── outbox.py              # OutboxService (enqueue delivery, fan-out to followers)
│   │   └── inbox.py               # InboxHandlerService (dispatch by activity type)
│   └── search/
│       ├── __init__.py
│       └── search.py              # SearchService (query, index on publish/update/delete)
│
├── infrastructure/
│   ├── __init__.py
│   ├── db/
│   │   ├── __init__.py
│   │   ├── session.py             # async_session_factory, get_session (context manager)
│   │   ├── models.py              # SQLAlchemy ORM mapped classes (actors, models,
│   │   │                          #   versions, activities, delivery_queue, follows)
│   │   ├── repositories/
│   │   │   ├── __init__.py
│   │   │   ├── actors.py          # SQLAlchemyActorRepository implements AbstractActorRepository
│   │   │   ├── models.py          # SQLAlchemyModelRepository
│   │   │   └── activities.py      # SQLAlchemyActivityRepository
│   │   └── migrations/
│   │       ├── env.py             # Alembic env (async-capable)
│   │       ├── script.py.mako
│   │       └── versions/          # Alembic revision files
│   ├── ipfs/
│   │   ├── __init__.py
│   │   └── kubo.py                # KuboClient: add(), pin(), unpin(), gateway_url()
│   ├── federation/
│   │   ├── __init__.py
│   │   ├── client.py              # httpx AP client: send signed POST, fetch remote object
│   │   ├── signatures.py          # HTTP Signatures (Cavage draft) sign + verify
│   │   │                          #   uses `cryptography` RSA-SHA256
│   │   └── queue.py               # ARQDeliveryQueue implements AbstractDeliveryQueue;
│   │                              #   ARQ worker task definitions
│   └── search/
│       ├── __init__.py
│       └── postgres_fts.py        # PostgresFTSAdapter implements AbstractSearchPort
│                                  #   tsvector index, ranked websearch_to_tsquery
│
└── interface/
    ├── __init__.py
    ├── app.py                     # create_app() FastAPI factory; lifespan, routers,
    │                              #   middleware registration
    ├── api/
    │   ├── __init__.py
    │   ├── actors.py              # /users/{username} — actor profile, follow, unfollow
    │   ├── inbox.py               # /users/{username}/inbox — receive AP activities (POST)
    │   ├── outbox.py              # /users/{username}/outbox — paginated activity list (GET)
    │   ├── models.py              # /users/{username}/{slug} — model CRUD, versioning
    │   ├── search.py              # /search — full-text search endpoint
    │   ├── well_known.py          # /.well-known/webfinger, nodeinfo, host-meta
    │   └── ipfs_gateway.py        # /ipfs/{cid} — proxy to kubo HTTP gateway
    ├── schemas/
    │   ├── __init__.py
    │   ├── actors.py              # ActorResponse, WebFingerResponse, etc.
    │   ├── models.py              # ModelResponse, ModelVersionResponse, PublishRequest
    │   ├── activities.py          # ActivityResponse, BuiltRequest, PinRequest
    │   └── search.py              # SearchRequest, SearchResultItem
    ├── middleware/
    │   ├── __init__.py
    │   ├── content_negotiation.py # Accept: application/activity+json → AP JSON-LD;
    │   │                          #   Accept: application/json → clean JSON;
    │   │                          #   default → HTML redirect to Next.js frontend
    │   └── correlation_id.py      # Inject/propagate X-Correlation-ID; structured log ctx
    └── dependencies/
        ├── __init__.py
        ├── db.py                  # get_session() — yields AsyncSession via Depends()
        ├── repositories.py        # get_actor_repo(), get_model_repo(), etc. — Depends factories
        ├── services.py            # get_signup_service(), get_inbox_handler(), etc.
        └── commit.py              # commit_on_success() — thin helper; calls session.commit()
                                   #   after route handler completes without error
```

---

## 4. ActivityPub library decision

**Decision: hand-rolled httpx + HTTP Signatures. Do not use `bovine`.**

Rationale:

1. **Custom vocabulary is significant.** Built extends ActivityPub with `Model`, `Built`, `Pin`,
   and `Mirror` object/activity types, a custom JSON-LD context, and non-standard fallback
   rendering rules for Mastodon compatibility. `bovine` imposes its own conventions around
   object serialisation and inbox routing. Those conventions would fight our domain model at
   every turn.

2. **HTTP Signatures are implementable cleanly.** The Cavage draft (the de-facto standard used
   by Mastodon and the Fediverse at large) requires RSA-SHA256 signing of a canonicalised header
   string. This is a ~150-line implementation using `cryptography` (already in the dependency
   list for keypair management) plus `httpx` request hooks. There is no need for a framework
   dependency to accomplish this.

3. **Fewer transitive dependencies.** `bovine` pulls in `aiohttp` or similar; we are already
   committed to `httpx` throughout. One HTTP client, one mental model.

4. **Debuggability.** When federation breaks (and it will), having hand-written signature
   verification code means the failure surface is local and readable. A framework abstraction
   adds an extra indirection layer at exactly the point where you need clarity.

**Caveat — check before finalising:** `bovine`'s maintenance trajectory should be verified
before treating this decision as closed. If `bovine` has had active releases in 2025–2026,
meaningful open-issue resolution, and active contributor activity, revisit. A well-maintained
library with 2025-era support for custom vocabularies and async-native httpx adapters would
change the calculus. Check the PyPI release history and GitHub issue tracker on the first PR
that touches federation code.

---

## 5. Commit discipline

**Only the `interface/` layer calls `session.commit()`.**

Repository methods in `infrastructure/db/repositories/` call `session.flush()` to write
pending changes to the transaction and `session.refresh(entity)` to reload server-generated
fields (e.g., auto-increment IDs, `created_at` defaults, computed columns). They do not
commit.

This rule exists because:

- A use case in `application/` may call multiple repository methods that together form a
  single atomic unit of work. Committing inside a repository method would make partial
  commits impossible to prevent.
- Route handlers in `interface/` are the natural transaction boundary — they own the request
  lifecycle. If the handler raises an exception, the session is rolled back; if it returns
  successfully, the commit helper fires.
- Tests can replace `commit()` with a rollback or a no-op without touching repository or
  application code.

**Pattern in `interface/dependencies/commit.py`:**

```python
from contextlib import asynccontextmanager
from sqlalchemy.ext.asyncio import AsyncSession

@asynccontextmanager
async def commit_on_success(session: AsyncSession):
    try:
        yield
        await session.commit()
    except Exception:
        await session.rollback()
        raise
```

Route handlers that mutate state wrap their use-case call inside `commit_on_success`. Read-only
handlers do not need it.

**Repository method pattern:**

```python
async def save(self, actor: Actor) -> Actor:
    orm_actor = _to_orm(actor)
    self._session.add(orm_actor)
    await self._session.flush()
    await self._session.refresh(orm_actor)
    return _to_domain(orm_actor)
```

**Exception — background service loops:**

Background services (e.g., the ARQ worker, any periodic delivery-retry loop) have no route
handler scope and therefore no `commit_on_success` context. They are a **permitted exception**
to the rule above. Background service loop bodies open their own `AsyncSession`, process a batch
of work, and call `session.commit()` directly after each successful batch. They must still roll
back on exception. This pattern does not violate REPO-1; reviewers should not flag
`session.commit()` calls that appear inside a background service loop body.

---

## 6. Import rule table

| Layer | May import from | Must NOT import from |
|---|---|---|
| `domain/` | `stdlib`, `typing`, `dataclasses`, `abc` | `application/`, `infrastructure/`, `interface/`, any third-party library |
| `application/` | `domain/`, `stdlib`, `typing` | `infrastructure/`, `interface/`, `fastapi`, `sqlalchemy`, `httpx`, `arq` |
| `infrastructure/` | `domain/`, `stdlib`, third-party (`sqlalchemy`, `httpx`, `cryptography`, `arq`, etc.) | `application/`, `interface/` |
| `interface/` | `application/`, `infrastructure/` (session + client factories via `dependencies/` only), `domain/` (entity types for type annotations), `fastapi`, `pydantic`, `stdlib` | Business logic from `infrastructure/` directly; `application/` bypassed by direct repo/infra calls in route handlers |

**Clarification on `interface/` importing `infrastructure/`:** route handlers must not
instantiate SQLAlchemy repositories or kubo clients directly. They receive them through
`Depends()` factories in `dependencies/`. The dependency factories *do* import from
`infrastructure/` — that is the one sanctioned crossing point.

---

## Open architecture questions

All five questions from the initial draft have been resolved. Decisions are recorded below for
auditability.

1. **Search backend for v0.1.** *(Resolved)* Postgres FTS only in v0.1. Meilisearch is deferred
   to the v0.2 backlog. The `AbstractSearchPort` interface keeps the swap clean when the time
   comes. No Meilisearch container in v0.1.

2. **Delivery queue backing store.** *(Resolved)* Redis confirmed as the ARQ backing store.
   docker-compose services: `postgres`, `kubo`, `redis`. Wire `ARQDeliveryQueue` against Redis.
   A Postgres `SKIP LOCKED` fallback is not needed for v0.1.

3. **`bovine` final check.** *(Resolved)* Hand-rolled httpx + HTTP Signatures confirmed as the
   federation implementation. On the first PR that touches `infrastructure/federation/`, do a
   quick sanity check of `bovine`'s PyPI release history for 2025–2026 activity — but the
   decision stands regardless. No action required before writing federation code.

4. **Pydantic in `domain/`?** *(Resolved)* Pydantic v2 is permitted in `domain/` for **value
   objects only** — immutable, validated data containers. It must NOT be used for database models
   or FastAPI-specific schemas inside `domain/`. The existing rule "no framework imports" applies
   to `fastapi`, `sqlalchemy`, and `httpx`. Pydantic v2 is considered infrastructure-adjacent
   enough to serve as a domain-level tool. Update the import rule table accordingly (see §6).

5. **Content negotiation middleware scope.** *(Resolved)* In v0.1, an `Accept: text/html` request
   to any AP endpoint returns **406 Not Acceptable** with a JSON error body. No frontend exists;
   there is no redirect target. The middleware in `interface/middleware/content_negotiation.py`
   returns 406 for all AP endpoints when the Accept header is `text/html`.
