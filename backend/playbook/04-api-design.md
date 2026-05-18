# 04 — API Design

## 1. Content Negotiation

Every AP-facing endpoint serves two machine representations and one human
representation. The correct representation is selected by inspecting the
`Accept` header on every inbound request.

### Accepted media types and responses

| Accept value | Response |
|:---|:---|
| `application/activity+json` | ActivityPub JSON-LD — full `@context`, custom vocabulary, federation-grade |
| `application/ld+json; profile="https://www.w3.org/ns/activitystreams"` | Same as above |
| `application/json` | Simplified REST JSON — no `@context`, flat structure, for SDK / frontend consumers |
| `text/html` | 406 Not Acceptable (no frontend in v0.1; see §1 implementation note) |
| Anything else | 406 Not Acceptable (RFC 7807 body, per §2 below) |

The `application/activity+json` and `application/ld+json;profile=...` branches
are semantically identical in output. Both receive a full JSON-LD document
with `@context`, `id`, `type`, and all federation-grade fields.

The `application/json` branch returns a flat dict: no `@context`, `id` renamed
to `url` where more natural, `type` omitted or simplified, numeric counts
inlined. This representation is what the Next.js frontend and any third-party
SDK will consume. It must never be sent to a federation peer.

### Implementation

Use a **single `NegotiatedResponse` class** plus a **content-negotiation
middleware** that runs before routing. Do not use per-route `if/else` on the
`Accept` header — that pattern silently breaks when a route is added without
the check.

**Middleware responsibility:**
1. Parse `Accept` into a list of media ranges with quality values (use
   `email.headerregistry` or a small inline parser — do not import a
   third-party content-negotiation library for this).
2. Resolve to one of four cases: `ap`, `json`, `html`, `none`.
3. Attach the resolved case to `request.state.accept_mode`.
4. For `html`: return a 406 Problem Details response immediately, before the
   route handler runs. No frontend exists in v0.1 and no redirect target is
   defined. This will change to a `RedirectResponse(303)` in Phase 5 when the
   frontend is deployed.
5. For `none`: return a 406 Problem Details response immediately.
6. For `ap` or `json`: let the request proceed.

**`NegotiatedResponse` class:**

```python
from fastapi.responses import JSONResponse

class NegotiatedResponse(JSONResponse):
    """Serialise an AP object or REST dict based on request.state.accept_mode."""

    def __init__(
        self,
        ap_content: dict,        # full JSON-LD, ready to serialise
        rest_content: dict,      # flat REST dict, ready to serialise
        accept_mode: str,        # "ap" | "json"
        status_code: int = 200,
        **kwargs,
    ) -> None:
        content = ap_content if accept_mode == "ap" else rest_content
        media_type = (
            "application/activity+json"
            if accept_mode == "ap"
            else "application/json"
        )
        super().__init__(content=content, status_code=status_code,
                         media_type=media_type, **kwargs)
```

Routes receive `accept_mode: str = Depends(get_accept_mode)` (a dependency
that reads `request.state.accept_mode`) and pass it to `NegotiatedResponse`.

**`@context` value for AP responses:**

```json
[
  "https://www.w3.org/ns/activitystreams",
  "https://built.xqua.org/ns/v1"
]
```

This is the only permitted `@context`. Inline context objects are forbidden.

### What the `application/json` representation omits

- `@context`
- JSON-LD `type` arrays (use a single string or omit)
- `to`, `cc` audience fields
- `attributedTo` (replaced by a nested `author` object with `username` and
  `url` for readability)
- `tag` array (replaced by a `tags: [string]` shorthand)

The REST representation must be documented in the OpenAPI schema. It is the
shape that `response_model` validates.

### Default when `Accept` is absent

Treat an absent `Accept` header as `*/*`. Resolve to `json` (REST). This
covers curl-without-headers and health-check probes. Federation peers always
send an explicit `Accept`.

---

## 2. Error Responses

All errors use **RFC 7807 Problem Details** (application/problem+json).

### Shape

```json
{
  "type": "https://built.xqua.org/problems/validation-error",
  "title": "Validation Error",
  "status": 422,
  "detail": "field 'license' is required and was not provided",
  "instance": "/users/leo/parametric-bracket"
}
```

- `type`: a URI that identifies the problem class. Use
  `https://built.xqua.org/problems/{slug}` for application errors. Use
  `about:blank` only when no better URI exists (avoid).
- `title`: short human-readable summary of the problem class (not the
  specific occurrence). Stable across occurrences of the same type.
- `status`: HTTP status code as an integer, mirrored here for clients that
  parse only the body.
- `detail`: occurrence-specific description. Safe to show to end users. Must
  not include stack traces, SQL error text, or internal identifiers.
- `instance`: the request path that triggered the error.

### Registration

Register exception handlers globally in `app.py`, not on individual routers:

```python
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

app = FastAPI()

@app.exception_handler(RequestValidationError)
async def validation_handler(
    request: Request, exc: RequestValidationError
) -> JSONResponse:
    return problem_response(
        type_slug="validation-error",
        title="Validation Error",
        status=422,
        detail=_format_validation_errors(exc.errors()),
        instance=str(request.url.path),
    )
```

Define a single `problem_response()` helper that constructs the dict and
returns a `JSONResponse` with `media_type="application/problem+json"`.

### Hard rules

- Never return a raw string in an error body. `raise HTTPException(detail="...")`
  is forbidden — the default FastAPI handler does not produce RFC 7807. Use the
  custom handler.
- Never let an unhandled exception surface a traceback to the HTTP client.
  Register a catch-all `Exception` handler that returns a 500 problem response
  and logs via `logger.exception()`.
- Signature verification failures (§5) return 401 with type
  `https://built.xqua.org/problems/signature-verification-failed`.
- Inbox duplicate receipt (§4) is not an error — return 200. First receipt returns 202.

### Standard problem type slugs

| Slug | HTTP status | When |
|:---|:---|:---|
| `not-found` | 404 | Resource does not exist |
| `validation-error` | 422 | Request body or query param failed validation |
| `signature-verification-failed` | 401 | HTTP Signature absent, expired, or invalid |
| `forbidden` | 403 | Authenticated but not authorised |
| `unsupported-media-type` | 415 | Wrong Content-Type on POST/PUT |
| `not-acceptable` | 406 | Accept header cannot be satisfied |
| `slug-conflict` | 409 | Model slug already taken by this actor |
| `gone` | 410 | Resource was deleted (Tombstone) |
| `rate-limited` | 429 | Too many requests |
| `internal-error` | 500 | Unhandled exception |

---

## 3. Pagination

Built uses ActivityPub `OrderedCollection` / `OrderedCollectionPage` semantics
for all paginated endpoints, regardless of whether the caller is a federation
peer or an SDK consumer. The REST representation flattens the collection
envelope (see below).

### Cursor-based pagination

Pagination is cursor-based, never offset-based. Offsets are unstable: a new
item inserted at position 5 shifts every subsequent page, causing duplicates
and gaps across page boundaries.

**Cursor format:** opaque base64url-encoded string encoding a `(published_at,
id)` tuple. Example construction:

```python
import base64, json

def encode_cursor(published_at: str, object_id: str) -> str:
    payload = json.dumps([published_at, object_id], separators=(",", ":"))
    return base64.urlsafe_b64encode(payload.encode()).decode().rstrip("=")

def decode_cursor(cursor: str) -> tuple[str, str]:
    padded = cursor + "=" * (-len(cursor) % 4)
    payload = base64.urlsafe_b64decode(padded).decode()
    published_at, object_id = json.loads(payload)
    return published_at, object_id
```

The cursor is opaque to clients. Clients must not construct or interpret it;
they must only pass back the value received in `next` or `prev`.

### Page size

Default: 20 items. Maximum: 100 items. Requests for `page_size > 100` are
clamped to 100 (not rejected).

### AP collection response (top-level)

The endpoint without a cursor (`GET /users/leo/outbox`) returns an
`OrderedCollection`:

```json
{
  "@context": ["https://www.w3.org/ns/activitystreams", "https://built.xqua.org/ns/v1"],
  "type": "OrderedCollection",
  "id": "https://built.xqua.org/users/leo/outbox",
  "totalItems": 142,
  "first": "https://built.xqua.org/users/leo/outbox?cursor=eyJwdWJsaXNoZWQiOiIyMDI2LTA1...&page_size=20"
}
```

The collection endpoint returns only `totalItems` and `first`. It does not
inline items.

### AP collection page response

The endpoint with a cursor (`?cursor=...`) returns an `OrderedCollectionPage`:

```json
{
  "@context": ["https://www.w3.org/ns/activitystreams", "https://built.xqua.org/ns/v1"],
  "type": "OrderedCollectionPage",
  "id": "https://built.xqua.org/users/leo/outbox?cursor=eyJwdWJsaXNoZWQiOi...&page_size=20",
  "partOf": "https://built.xqua.org/users/leo/outbox",
  "orderedItems": [ /* ... */ ],
  "next": "https://built.xqua.org/users/leo/outbox?cursor=eyJwdWJsaXNoZWQiOiIyMDI2LTA0...&page_size=20",
  "prev": "https://built.xqua.org/users/leo/outbox?cursor=eyJwdWJsaXNoZWQiOiIyMDI2LTA1...&page_size=20&direction=prev"
}
```

`next` is omitted when this is the last page. `prev` is omitted when this is
the first page.

### REST representation of a page

The `application/json` flattening:

```json
{
  "total": 142,
  "page_size": 20,
  "next_cursor": "eyJwdWJsaXNoZWQiOiIyMDI2...",
  "prev_cursor": null,
  "items": [ /* ... */ ]
}
```

`next_cursor` and `prev_cursor` are `null` when absent (not omitted).

---

## 4. Inbox Idempotency

The inbox (`POST /users/{username}/inbox`) must be idempotent on `Activity.id`.

### Status codes

| Condition | Status code | Notes |
|:---|:---|:---|
| Successful receipt (new activity, accepted for async processing) | **202 Accepted** | Standard ActivityPub behavior; processing is async and not yet complete |
| Duplicate receipt (same `Activity.id` already processed) | **200 OK** | Body indicates already handled; do not return 201 or 409 |
| Signature verification failure | **401 Unauthorized** | See §5; no write occurs |
| Malformed activity (missing `id`, non-HTTPS URI, schema failure) | **422 Unprocessable Entity** | RFC 7807 body |

### Rules

1. On receipt of an activity, look up `Activity.id` in the local activity
   store before processing.
2. If already present: return **200 OK** with a body indicating it was already
   handled. Do not re-process. Do not return 201 (implies creation) or 409
   (implies an error).
3. Log a warning on duplicate receipt:
   ```python
   logger.warning(
       "Duplicate activity received — ignoring",
       activity_id=activity.id,
       actor=activity.actor,
   )
   ```
4. If not present: persist the activity record first, then enqueue for
   processing, then return **202 Accepted**. The persistence step is the
   idempotency gate — if the server crashes between persist and enqueue, the
   job queue must handle redelivery by checking the activity store again before
   processing.

### Activity ID requirements

An inbound activity with no `id` field must be rejected with 400
(`validation-error`). An `id` that is not an absolute HTTPS URI must be
rejected with 400. These are not valid ActivityPub activities.

---

## 5. HTTP Signatures

All federated communication is authenticated with HTTP Signatures using the
**Cavage draft** (draft-cavage-http-signatures-12), which is the de facto
ActivityPub standard.

### Algorithm

RSA-SHA256. No other algorithms are accepted on inbound signatures. Outbound
signatures use the instance's RSA keypair (2048-bit minimum, 4096-bit
recommended). Keys are stored in the database per-actor and rotatable without
changing the actor URI.

### Headers to sign

**Outbound (federated POST to a remote inbox):**

```
(request-target)
host
date
digest
content-type
```

`Digest` is a SHA-256 of the raw request body, base64-encoded:
`SHA-256=<base64>`. It is required for all POST requests, including empty
bodies.

`Date` must be within ±30 seconds of the current time when verified by the
remote server. Set it immediately before signing, not at activity creation
time.

**Inbound verification:** require `(request-target)`, `host`, `date`, and
`digest` to be present in the signed headers. Reject with 401 if any are
absent.

### Verify-then-process order

Signature verification happens **before any database write**. The sequence is:

1. Parse the `Signature` header.
2. Fetch the actor's public key from the `keyId` URL (with caching; see
   below).
3. Verify the signature over the canonical header string.
4. If verification fails: return 401, log a warning, stop.
5. If verification passes: proceed to idempotency check (§4), then persist,
   then enqueue.

Never write to the database before verification is complete. An attacker who
can cause repeated 500s during DB writes (e.g. by crafting activities with
valid-looking but unusable IDs) must not be able to corrupt state.

### Public key fetching and caching

Fetch the actor document at `keyId` using `httpx` with the `Accept:
application/activity+json` header. Extract `publicKey.publicKeyPem`. Cache the
result in-process for 5 minutes (a simple TTL dict is sufficient; a Redis
cache is not required in v0.1). On cache miss, always re-fetch.

If the remote actor document cannot be fetched (network error, 404, malformed
JSON): return 401. Do not return 500. The activity is considered
unverifiable.

### Key exposure

Every actor document (`GET /users/{username}`) must include the `publicKey`
object:

```json
"publicKey": {
  "id": "https://built.xqua.org/users/leo#main-key",
  "owner": "https://built.xqua.org/users/leo",
  "publicKeyPem": "-----BEGIN PUBLIC KEY-----\n..."
}
```

The key ID convention is `{actor_url}#main-key`.

### Outbound delivery

All outbound federated POSTs (to remote inboxes) must be signed. Unsigned
outbound requests are a bug, not a configuration option.

Delivery is handled by the ARQ job queue (see `02-conventions.md §Async`). The
signing step runs inside the delivery job, immediately before the HTTP call,
so `Date` is accurate at the moment of transmission.

---

## 6. Endpoint Reference

All endpoints below are served at the base URL `https://{instance_domain}`.
Auth column values:
- **None** — public, no authentication required
- **Session** — authenticated user session (JWT bearer token; `Authorization: Bearer <token>`)
- **HTTP-Sig** — HTTP Signature from a federated actor

### ActivityPub / Federation Endpoints

These endpoints participate in the AP protocol. They respond to `Accept:
application/activity+json` (or ld+json profile) and `application/json`.
See §1 for content negotiation rules.

| Method | Path | Auth | Description |
|:---|:---|:---|:---|
| GET | `/users/{username}` | None | Actor (Person) document. Entry point for WebFinger resolution and federation peering. Includes `publicKey`. See §5 for key format. |
| POST | `/users/{username}/inbox` | HTTP-Sig | Receive federated activities. Signature verified before any write. Returns 202 on successful receipt, 200 on duplicate `Activity.id`, 401 on signature failure, 422 on malformed activity. See §4, §5. |
| GET | `/users/{username}/outbox` | None | Paginated `OrderedCollection` of activities. Returns collection envelope or page depending on `cursor` param. See §3. |
| GET | `/users/{username}/followers` | None | Paginated `OrderedCollection` of follower actor URIs. See §3. |
| GET | `/users/{username}/following` | None | Paginated `OrderedCollection` of following actor URIs. See §3. |
| GET | `/users/{username}/pinned` | None | Paginated `OrderedCollection` of Model URIs pinned by this user. See §3. |
| GET | `/users/{username}/built` | None | Paginated `OrderedCollection` of Built activities by this user. See §3. |

### Model Endpoints

| Method | Path | Auth | Description |
|:---|:---|:---|:---|
| GET | `/users/{username}/{model-slug}` | None | Model object at its latest version. Returns the most recently published version's metadata. Includes `versions` collection link. |
| GET | `/users/{username}/{model-slug}/v/{n}` | None | Specific immutable version of a Model. `n` is a positive integer. The version object is the stable content-addressable resource. |
| GET | `/users/{username}/{model-slug}/versions` | None | Paginated `OrderedCollection` of all version objects for this model, newest first. See §3. |
| GET | `/search` | None | Full-text search over models. Returns `OrderedCollection` of Model objects. See §7 for full spec. Filters: `format`, `license`, `instance`. |

### Indirect Objects and Collections

| Method | Path | Auth | Description |
|:---|:---|:---|:---|
| GET | `/activities/{id}` | None | Retrieve a single Activity by its local ID. Returns 404 if deleted (not Tombstone — activities do not get Tombstoned, they are removed). |
| GET | `/objects/{id}` | None | Retrieve a single Object (Built, Remix, etc.) by its local ID. Returns 410 with Tombstone representation if deleted. |

<!-- Collection objects (`/collections/{username}/{slug}`) are defined for v0.2+. No contract tests are required for this endpoint in v0.1. -->

### Well-Known Discovery

These endpoints have no AP content negotiation — they return their canonical
format unconditionally.

| Method | Path | Auth | Response format | Description |
|:---|:---|:---|:---|:---|
| GET | `/.well-known/webfinger` | None | `application/jrd+json` | WebFinger lookup. Required query param: `resource=acct:{username}@{domain}`. Returns JRD with `self` link to actor URL. |
| GET | `/.well-known/nodeinfo` | None | `application/json` | NodeInfo 2.1 schema. Returns `links` array pointing to `/nodeinfo/2.1`. |
| GET | `/.well-known/host-meta` | None | `application/xrd+xml` | XRD document with WebFinger template. Required for Mastodon bridge compatibility. |

### IPFS Gateway Proxy

| Method | Path | Auth | Description |
|:---|:---|:---|:---|
| GET | `/ipfs/{cid}` | None | Proxy request to the local kubo gateway. Streams the response. Does not re-serve content from the database. Rate-limited per IP. |

### REST-Only Endpoints

These endpoints are not part of the ActivityPub URI scheme. They do not
respond to `application/activity+json`. They use `application/json`
exclusively for both request and response bodies.

| Method | Path | Auth | Description |
|:---|:---|:---|:---|
| POST | `/auth/signup` | None | Create a new local account. Body: `{username, display_name, password}` (password min 12 chars; `email` optional). Returns `{access_token, token_type: "bearer", actor_id}`. |
| POST | `/auth/login` | None | Authenticate an existing account. Body: `{username, password}`. Returns `{access_token, token_type: "bearer", actor_id}`. |
| POST | `/users/{username}/models` | Session | Create a new model. Body: `{name, description, license, format}` plus optional file (multipart). Reserves the slug, sets metadata, publishes v1 if a file is included. Returns the new Model object. If no file is included, returns a draft state (no AP activity emitted until first file is published). |
| POST | `/users/{username}/{model-slug}/versions` | Session | Publish a new version of an existing model. The model slug must already exist. Multipart body: file + optional updated metadata. Increments the version number, adds to IPFS, emits `Update` activity to followers and pinners. |
| POST | `/users/{username}/{model-slug}/built` | Session | Submit a Built activity (physical realization). Body: optional photo, material, machine, notes. Federates to the model author's followers and the builder's followers. |
| POST | `/users/{username}/{model-slug}/pin` | Session | Pin a model. Triggers IPFS pin of the model's CID on this instance. Emits `Pin` activity. |
| POST | `/users/{username}/{model-slug}/remix` | Session | Start a remix. Creates a new draft Model with `derivedFrom` set to the source model URI. Returns the draft's edit URL. |

---

## 7. Search Endpoint

`GET /search` is a public endpoint that performs full-text search over model
objects — both local and remote models cached from federation.

### Query parameters

| Parameter | Type | Required | Description |
|:---|:---|:---|:---|
| `q` | string | Yes | Full-text search query over model name, description, and tags |
| `format` | string | No | Filter by file format (e.g. `FCStd`, `OpenSCAD`, `STL`). Exact match against `format` field. |
| `license` | string | No | Filter by SPDX license identifier (e.g. `CC-BY-4.0`, `MIT`). Exact match. |
| `instance` | string | No | If `local`, restricts results to models originating from this instance. Omit to include federated cached models. |
| `cursor` | string | No | Opaque pagination cursor. See §3. |
| `page_size` | integer | No | Number of results per page. Default 20, maximum 100. |

### Authentication

None required. This is a public endpoint.

### Content negotiation

Responds to both `application/json` and `application/activity+json`. Under AP,
returns an `OrderedCollection` (or `OrderedCollectionPage` when `cursor` is
present) whose `orderedItems` are Model objects. Under REST, returns the
flattened pagination envelope (see §3).

### Search implementation (v0.1)

Full-text search is implemented with **Postgres FTS** (`tsvector` / `tsquery`)
over a pre-computed `search_vector` column on the `models` table. The column is
built from:

1. `name` (weight A)
2. `description` (weight B)
3. tags joined into a space-separated string (weight B)

Index: `GIN` on `search_vector`. The column is updated via a trigger on
`INSERT` / `UPDATE`.

Query construction:

```python
from sqlalchemy import func, text

def build_fts_query(q: str):
    # plainto_tsquery handles multi-word phrases safely (no injection risk)
    return func.plainto_tsquery("english", q)

stmt = (
    select(Model)
    .where(Model.search_vector.op("@@")(build_fts_query(q)))
    .order_by(func.ts_rank(Model.search_vector, build_fts_query(q)).desc())
)
```

Apply `format`, `license`, and `instance` filters as additional `.where()`
clauses before execution.

### Example response (AP)

```json
{
  "@context": ["https://www.w3.org/ns/activitystreams", "https://built.xqua.org/ns/v1"],
  "type": "OrderedCollection",
  "id": "https://built.xqua.org/search?q=parametric+bracket&format=FCStd",
  "totalItems": 7,
  "first": "https://built.xqua.org/search?q=parametric+bracket&format=FCStd&cursor=eyJwdWJsaXNoZWQi..."
}
```

### Example response (REST)

```json
{
  "total": 7,
  "page_size": 20,
  "next_cursor": null,
  "prev_cursor": null,
  "items": [
    {
      "url": "https://built.xqua.org/users/leo/parametric-bracket",
      "name": "Parametric Bracket",
      "format": "FCStd",
      "license": "CC-BY-4.0",
      "author": { "username": "leo", "url": "https://built.xqua.org/users/leo" },
      "published": "2026-04-01T12:00:00Z"
    }
  ]
}
```

---

## 8. Mastodon-Compatible Fallback Rendering

This section is **normative**. Every Built-specific ActivityPub object type
MUST degrade gracefully to standard ActivityStreams when consumed by software
that does not understand the Built custom vocabulary. The rule is:

> If a Mastodon instance (or any conforming AP implementation) ingests a Built
> object and ignores every field it does not recognise, the result MUST still
> render as something meaningful — not as a blank post.

### Model objects

A `Model` object MUST include:

- **`type`**: an array `["Object", "Model"]`. Mastodon uses `type` for
  rendering decisions and ignores unknown entries in the array; `"Object"`
  ensures a fallback rendering path is available.
- **`content`**: an HTML string summarising the model. Minimum content: the
  model name, file format, license, and a brief description. Mastodon renders
  this as the post body.
  ```json
  "content": "<p><strong>Parametric Bracket</strong> · FCStd · CC-BY-4.0</p><p>Fully parametric shelf bracket. Adjust width, depth, and wall thickness in the FreeCAD spreadsheet.</p>"
  ```
- **`attachment`**: array with at least one `Image` entry using an **HTTPS**
  URL (not `ipfs://`). Mastodon will not load `ipfs://` URLs. Use the IPFS
  HTTP gateway URL for the preview image.
  ```json
  "attachment": [
    {
      "type": "Image",
      "mediaType": "image/png",
      "url": "https://built.xqua.org/ipfs/bafybeig...",
      "name": "Preview render of Parametric Bracket"
    }
  ]
  ```
- **`tag`**: array of `Hashtag` entries for discoverability on Mastodon.
  ```json
  "tag": [
    { "type": "Hashtag", "name": "#FreeCAD", "href": "https://built.xqua.org/tags/freecad" },
    { "type": "Hashtag", "name": "#OpenHardware", "href": "https://built.xqua.org/tags/openhardware" }
  ]
  ```
- **`url`**: the canonical human-readable page for the model. In v0.1 this
  points to the API URL; in Phase 5 it will point to the frontend page.
  ```json
  "url": "https://built.xqua.org/users/leo/parametric-bracket"
  ```

### Remix objects

A `Remix` object MUST include **`inReplyTo`** pointing to the parent Model URI.
Mastodon renders activities with `inReplyTo` as replies, giving federation peers
context for the relationship without needing to understand the `Remix` type.

```json
"inReplyTo": "https://built.xqua.org/users/leo/parametric-bracket"
```

### Built objects

A `Built` activity's `object` MUST include:

- **`inReplyTo`**: pointing to the model URI that was built.
- **`attachment`** (if a photo was submitted): an `Image` entry with an HTTPS
  URL. Same rules as Model attachment — no `ipfs://` URLs.

### Pin objects

`Pin` activities MUST be federated as ActivityPub **`Like`** activities.
Mastodon understands `Like` natively and will render it as a boost/like on the
target object. The custom `Pin` vocabulary is included in the `@context` for
instances that support it, but `Like` is the federation wire format.

### Summary rule

> Every custom Object type MUST degrade gracefully to standard ActivityStreams
> when consumed by software that does not understand the custom vocabulary.
> `content`, `attachment`, `url`, and `tag` are the four fields that enable
> this. They MUST always be present on federated objects.

---

## 9. Slug Rules

### Format

Slugs must match the regex `[a-z0-9][a-z0-9-]*[a-z0-9]`.

- Lowercase ASCII alphanumeric characters and hyphens only.
- Must start and end with an alphanumeric character (no leading or trailing
  hyphens).
- Minimum length: 2 characters. Maximum length: 80 characters.
- Single-character slugs are not valid (the regex requires at least one
  character between the mandatory start and end alphanumeric).

### Immutability

Slugs are immutable after first publish. A slug belongs to the `(username,
slug)` pair and can never be reassigned to a different model, even after the
original model is deleted.

If an author needs to rename a model:

1. A new URI is minted with the new slug.
2. The old URI returns HTTP 301 to the new URI permanently.
3. An ActivityPub `Move` activity is sent to the actor's followers announcing
   the new canonical URI.
4. Remote instances that have cached the old URI must follow the 301 and update
   their local records. The `Move` activity carries the new `object` URI for
   instances that process AP activities before re-fetching.

### Slug conflict handling

If a user attempts to publish a model with a slug that already exists under
their account, return 409 (`slug-conflict`). If the slug was previously used
by a deleted model, it remains reserved and also returns 409 — slugs are never
recycled.

### Slug validation

Validate slugs at the API boundary using a Pydantic `AfterValidator`:

```python
import re
from typing import Annotated
from pydantic import AfterValidator

_SLUG_RE = re.compile(r"^[a-z0-9][a-z0-9-]*[a-z0-9]$")

def validate_slug(v: str) -> str:
    if not _SLUG_RE.match(v) or len(v) > 80:
        raise ValueError(
            "slug must be 2–80 characters, lowercase alphanumeric and hyphens, "
            "start and end with alphanumeric"
        )
    return v

Slug = Annotated[str, AfterValidator(validate_slug)]
```

Use `Slug` as the type for all slug fields in request schemas.
