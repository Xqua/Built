# Built — Draft Spec v0.0

*A federated commons for parametric design.*

> Project: **Built**. Past-tense verb, format-agnostic (CNC, lasercut, milled, sewn, woodworked, 3D-printed all qualify), and gives natural language to the activities: "Leo built this," "23 people have built this," "build a remix." Domain TBD — check `built.club`, `built.is`, `built.zone`, `getbuilt.com`, `built.tools` and pick the cleanest. Protocol can be referred to as the Built Protocol; reference instance can have its own subdomain.

---

## TL;DR

Built is a federated network for sharing parametric CAD models, starting with FreeCAD. Layered on ActivityPub for the social side, IPFS for the content side, designed from day one for replication, remix, and user ownership of data. The target experience is Thingiverse-quality for discovery and Mastodon-quality for community — with neither's failure modes.

---

## 1. The thesis

### Why this needs to exist

The FreeCAD community has no native sharing site. Models live in scattered GitHub repos with no discovery layer, in Printables uploads with `.fcstd` zipped as an afterthought, or in forum threads that nobody can search. The "Thingiverse for FreeCAD" gap has been documented for years. Several attempts have failed (Ondsel Lens shut down 2024), pivoted (Wikifactory toward enterprise PLM), or stalled (CadHub).

### Why federation, not centralization

Every centralized maker site dies. Thingiverse stagnated under successive owners. GrabCAD was acquired and frozen. Wikifactory pivoted. Pinshape vanished. The pattern is reliable: founder-led platforms either get acquired and decay, or fail to find revenue and shut down. The community's work dies with them.

Federation reframes the problem. There is no single platform to die. Designers own their data via portable identities and content-addressed files. Instances can come and go without losing the commons. The commons survives because nobody owns it.

### Why this hasn't broken out yet for makers

Mastodon needed a Twitter implosion to gain mainstream traction. There is no equivalent forcing function for makers — Thingiverse is mediocre, not catastrophic. The bar for adoption is therefore higher: the experience must be **visibly better** than centralized incumbents on day one, not merely ideologically better.

Two things carry the project:

1. **Philosophical alignment with the audience.** FreeCAD users are self-selected for open-source values. They already publish on GitHub, license CC-BY-SA, document their builds. They want what this offers — it just needs to exist and work well.

2. **UX that does not feel federated.** Federation must be invisible to users who don't care about it. They see "designs by people I follow," "trending this week," "search," "remix this." They do not see "configure your home instance," "WebFinger lookup failed," "content unavailable from origin." Complexity lives in the protocol, not in the product.

---

## 2. The protocol

### Stack overview

| Layer | Technology | Role |
|---|---|---|
| Social / identity / activity | ActivityPub | Federation envelope; who did what to whom |
| Content / storage | IPFS (default) | Immutable, content-addressed model files |
| Vocabulary | Custom JSON-LD context | Domain objects: Model, Remix, Print, etc. |
| Discovery | Relays + per-instance indexes | Global search without central authority |
| Bridge | Mastodon-compatible fallback rendering | Maker posts visible to existing fediverse |

### Actor model

**Person actors only.** Standard ActivityPub Person. Mastodon-native.

We considered Project-as-Actor (where each model has its own inbox/outbox) but rejected it: it would only have worked within Built and would have broken the Mastodon bridge, which is half the growth story. Following a maker via Mastodon and seeing their new models appear in your timeline as posts-with-images is more valuable than the "follow this specific gridfinity drawer" use case, which is better served by the Pin activity anyway (pinning notifies you of updates and replicates content to your instance — strictly more useful than passive following).

### Model identity & versioning

Models have a stable identity owned by the user:

```
https://built.club/users/leo/parametric-bracket
```

Versions are immutable, content-addressed sub-resources:

```
https://built.club/users/leo/parametric-bracket/v/1
https://built.club/users/leo/parametric-bracket/v/2
```

The model URI itself returns the latest version's metadata by default, with a `versions` collection enumerating history. When a new version is published, an `Update` activity goes to followers (renders in Mastodon as a normal post with updated attachment). When a user `Pin`s a model, they're notified on `Update` regardless of whether they follow the author.

This gives us four useful properties:

- Mastodon users follow makers, see their new models naturally
- Pinning gives "follow this specific model" semantics with replication as a bonus
- Versions are immutable so content-addressing works cleanly
- Slugs are immutable; renaming creates a redirect rather than breaking remote caches

### Custom objects

```yaml
Model:
  extends: ActivityStreams Object
  required:
    name: string
    format: enum [FCStd, OpenSCAD, CadQuery, Build123d, KiCad, ...]
    mainFile:
      href: URL (ipfs://, https://, ...)
      contentHash: sha256
      mediaType: MIME
      fileSize: bytes
    license: SPDX identifier
    attributedTo: Actor URI
  optional:
    thumbnail: Link
    mirrors: [URL]              # alternative fetch locations
    parameters: ParameterSchema # if customizable
    derivedFrom: Model URI      # remix lineage
    dependencies: [Model URI]   # builds-on relationships
    billOfMaterials: BoM
    printability: { needsSupports, recommendedNozzle, ... }
```

### Custom activities

- **Remix** — `Create` + `derivedFrom`. Mandatory link to parent Model. Renders in Mastodon as a Create with `inReplyTo`.
- **Built** — physical realization. "I built this." Optional photo, material, machine, notes. Federates to followers of the original model's author and to the builder's followers. The deepest signal of quality in any maker community — photos imply real effort and successful builds.
- **Pin** — explicit replication intent. The pinning instance fetches the file via IPFS and pins it locally. Pin count is public; notifications on Update flow to pinners. Doubles as "follow this specific model" without requiring a Project-as-Actor.
- **Mirror** — instance announces it holds a replica of a CID. Used for resilience routing and gateway fallback. Auto-emitted when an instance pins.

### Mastodon-compatible fallback rendering

Every custom Object MUST degrade gracefully when consumed by software that doesn't understand it. **This is non-negotiable.** Half the growth story is Built makers being followable from Mastodon and having their posts appear properly in timelines.

- **Model** → Note with `content` (HTML summary), `attachment` (thumbnail), `tag` (hashtags), link to the canonical model URL.
- **Remix** → Create of a Note with `inReplyTo` (the parent Model URI) — renders in Mastodon as a reply with attachment, which is exactly what we want semantically.
- **Built** → Note with photo attachment, `inReplyTo` the model — renders as "I built this!" reply with photo, naturally.
- **Pin** → Like — renders as a normal favorite in Mastodon.

Every architectural decision in Built is checked against "does this break the Mastodon bridge?" If yes, the bar to keep it is very high.

---

## 3. Technology stack

### Backend: Python + FastAPI

Modern async, excellent type hints, Pydantic for schema. The FreeCAD-scripting bonus is real: when (not if) the server needs to manipulate FCStd files (thumbnail rendering, parameter substitution, metadata extraction), FreeCAD's Python API is right there. No subprocess gymnastics.

**Core dependencies:**

- **FastAPI** — HTTP framework
- **SQLAlchemy 2.0 + Alembic** — DB + migrations
- **Pydantic v2** — validation + JSON-LD schema definition
- **httpx** — async HTTP client (for federation)
- **cryptography** — RSA keypair management + HTTP Signatures
- **ARQ** — Redis-based async job queue (cleaner than Celery for async-native apps)
- **Meilisearch client** — search

**ActivityPub library: undecided.** Two paths:

- `bovine` — Python AP framework, handles signature/inbox/outbox plumbing. Opinionated. Adds dependency on its conventions.
- Hand-rolled with `httpx` + signature lib. More code, but cleaner for a project with significant custom vocabulary. Final call deferrable until first PR.

### Database: PostgreSQL

- Activities, actors, follows, objects, delivery queue
- Postgres full-text search is fine for v0.1 (English + faceted enough)
- Meilisearch added when search becomes a bottleneck or needs typo tolerance / multi-language

### Content storage: IPFS via kubo sidecar — mandatory in v0.1

kubo runs as a separate Docker container. Web app talks to it via HTTP API:

- Upload → kubo `add` → returns CID → pinned by origin instance automatically
- Other instances pin on user action
- Download → instance's HTTP gateway proxies `/ipfs/<cid>` for browser users
- Native `ipfs://` URIs in the protocol; HTTPS gateways for the user-facing UX

**No storage abstraction in v0.1.** We considered making storage pluggable (S3, GitHub, local FS) and concluded it's over-engineering for a v0.1. One backend, one set of semantics, one debugging surface. Every instance behaves the same way. Documentation is single-path. The protocol schema does include `contentHash` and `mirrors` fields, so the door stays open: a v0.2 storage abstraction can be added without breaking v0.1 instances. We just don't build it until there's real demand from instance operators.

Mandatory IPFS also makes pinning semantically clean: `Pin` activity → `ipfs pin add <cid>` → file is now permanently replicated on this instance. No conditional logic depending on backend.

### Frontend: Next.js + React Server Components

SEO matters enormously here — Google search is the discovery funnel for non-federated users. Pages must render server-side. RSC handles this well.

- **shadcn/ui** for components (good defaults, customizable, no design-debt)
- **occt-import-js + three.js** for the 3D viewer (already prototyped; renders FCStd in-browser by parsing embedded BREP shapes; avoids needing a headless FreeCAD render service per instance — a significant infra saving)
- **Tanstack Query** for client-side data + cache
- Hosted separately from the backend; talks to the AP server via its REST API

### Federation plumbing

- **WebFinger** at `/.well-known/webfinger`
- **NodeInfo** at `/.well-known/nodeinfo`
- **HTTP Signatures** (Cavage draft, the de facto standard)
- **Relay subscriptions** — opt-in, multiple supported
- **Delivery queue with retry/backoff** — ARQ-backed

### Deployment

Reference docker-compose for instance operators: web (Next.js), api (FastAPI), postgres, redis, meilisearch, kubo. Six containers. Documented, opinionated, runs on a ~€20/month VPS for a small instance.

Heavier setups (own S3, separate CDN, scaled Postgres) documented as optional. Default config targets homelabs.

---

## 4. Community & UX — the differentiator

The protocol is the foundation. **The community tooling is the product.** Most of the project's success or failure lives here.

### Onboarding

First publish from "land on site" to "URL I can share" in under 5 minutes:

- GitHub OAuth as fast-path signup (most FreeCAD users have GitHub already)
- Email signup also offered
- Profile is optional; first publish doesn't require completing it
- Sensible defaults: public, CC-BY-SA, attribution-on
- Drag FCStd → auto-render thumbnail → autofill name from filename
- One textarea for description (Markdown supported, not required)
- Single "Publish" button

### Discovery surfaces

- **Home feed** — followed designers + followed projects
- **Local timeline** — what's been published on this instance
- **Federated timeline** — across all subscribed instances
- **Trending** — weighted by likes + prints + pins, time-decayed
- **Tags** — parametric, gridfinity, jigs, enclosures, etc.
- **Search** — full-text over local + cached remote
- **Format filter** — FCStd, OpenSCAD, KiCad
- **License filter** — CC-BY-SA, CC-BY, MIT, etc.
- **Printability filter** — has STL, parametric, supports-free

### The Built activity is the secret weapon

Thingiverse's "Makes" are the deepest signal of quality in any maker community — photos imply real effort and successful execution. The Built activity federates this natively and is the namesake of the project:

- One-tap from a project page: "I built this"
- Optional photo, material, machine, notes
- Federates to followers of the author *and* the builder
- Aggregates as a build count on the model
- Builds the maker's "what I've built" portfolio over time
- Works for any format — CNC, lasercut, milled, sewn, printed all qualify

Better than Thingiverse Makes because it crosses instances. Built on A, model on B, count updates everywhere.

### Remix as first-class

Clicking "Remix":

1. Fork recorded in lineage graph
2. New draft pre-populated with parent metadata
3. Upload modified FCStd
4. Publish creates a Remix activity → parent's followers see it
5. Bidirectional link on both project pages

Lineage visible on every project page: "Remixed from X. Has 12 remixes."

License compatibility checked at remix time — warn if you're remixing GPL into MIT.

### License clarity

SPDX identifiers only. Required field. Badge shown on every project. Filter-by-license is first-class. CC-BY-SA default but overridable. This is not pedantry — unclear licenses break commercial use, and commercial use is what sustains creator participation.

### Collections

User-curated lists. "My favorite gridfinity bins." "Tools I wish I had." "Reference designs for my robot project." Collections federate; follow a Collection to see new additions.

Solves discovery for niches too small to be tags but valuable as groupings.

### Notifications

Pin, Remix, Print on your project. Comment. Mention. Follow. Standard fare, but federated — works across instances automatically.

### Moderation

Per-instance, transparent, documented:

- Instance CoC visible on the home page
- Per-instance moderator team
- Block / mute / defederate at user and instance level
- Federated reports; instance mods can act cross-instance
- Tombstone propagation on delete

Templates for instance operators: starter CoC, moderation playbook, reporting workflow.

### Bridges

- **Mastodon** — automatic; AP-native. A maker is followable from any Mastodon account; publishes appear as posts-with-images.
- **Bluesky** — v0.3+ stretch goal via Bridgy Fed.

### Quality-of-life nicities

- **Build bounties / requests** — "can someone design X?" as a first-class object type. Designers can claim and respond. Builds community demand-side discovery.
- **BOM tracking** — list hardware needed (M3 screws, bearings, etc.) so a print can be planned end-to-end
- **Dependency graph** — "this design uses these other published parts" — federated, navigable
- **Comments are threaded** and federated (they're ActivityPub Notes attached to projects)
- **Diff view between versions** — show what changed between v1 and v2 of a model, parameter-level if possible

---

## 5. Governance & sustainability

### Protocol stewardship

A small open foundation governs the spec. Reference implementation under AGPL. Spec under CC0.

Founding stewards: 3–5 people, including project founders and invited FreeCAD community members (e.g. FreeCAD Project Association liaison, Ondsel Onwards grantees if interested). Expand by consensus.

### Instance autonomy

Each instance is sovereign. Operators set their own rules, moderate their community, choose their federation policy. The protocol does not require any particular CoC or moderation style.

The reference instance is one among many. No privileged status in the protocol.

### Funding

**Primary target: NLnet NGI0 Commons.** Federated commons infrastructure is squarely in scope. Deadline February 1, 2026. Pieter Hijma (Ondsel Lens grantee) is a potential co-applicant or letter-of-support author.

**Secondary: FreeCAD Project Association** Ondsel Onwards funds remain partially undistributed.

**Long-term:** foundation accepts grants, donations, sponsorships. No ads, no premium gating of community features. Optional paid services for instance operators (managed hosting, premium support) fund development without compromising the commons.

### Anti-capture

The foundation charter explicitly prohibits:

- Selling the protocol or trademarks
- Accepting funding requiring governance changes
- Token-based incentives
- Centralizing infrastructure (no mandatory tracker, no mandatory relay)

---

## 6. Roadmap

### v0.1 — single instance, federation-ready (3 months)

- Person actors only
- Model, Remix, Built, Pin objects/activities
- Stable model URIs with versioned sub-resources
- ActivityPub send/receive with HTTP Signatures
- IPFS-backed storage (mandatory), pinning
- Mastodon-compatible fallback rendering
- Onboarding, model page, profile page
- 3D viewer
- Search (local + cached remote)
- One relay subscription
- Self-host docker-compose
- Spec doc v0.1 published

NLnet-applicable scope.

### v0.2 — replication & discovery (3 months)

- Multi-relay subscriptions
- Federated search via relay indexing
- Mirror activities (instances announcing replicas)
- Collection objects
- Lineage visualization
- Bounty/request object type

### v0.3 — ecosystem (3-6 months)

- Bluesky bridge (Bridgy Fed)
- WebTorrent acceleration for popular files
- Additional formats treated equally (KiCad, OpenSCAD)
- Mobile-first reading experience
- Public REST API for third-party apps

### v1.0 — production maturity

- Instance operator dashboard
- Comprehensive moderation tooling
- Account migration / data portability
- Backup / restore protocols
- Public protocol conformance test suite

---

## 7. Open questions

- **Domain.** Check availability of `built.club`, `built.is`, `built.zone`, `built.tools`, `getbuilt.com`. Pick before any deployment.
- **Foundation legal structure.** Association loi 1901 (FR, simplest given founder location) vs. Stichting (NL) vs. US 501(c)(3).
- **Initial hosting.** Founder homelab vs. sponsored cloud? Both, eventually.
- **AP library.** `bovine` vs. hand-rolled with httpx + signature lib. Decide on first PR.
- **Search.** Postgres FTS vs. Meilisearch in v0.1. FTS first; Meili when needed.
- **Mod tooling in v0.1.** Ship basic mod UI, or defer to v0.2?
- **Pieter Hijma collaboration.** Co-applicant on NLnet, or independent and friendly?
- **FreeCAD Project Association alignment.** Pitch as official-ish, or independent commons?

---

## Appendix A — URI scheme (lock before code)

```
/users/{username}                          — Actor (Person)
/users/{username}/inbox                    — POST: receive activities
/users/{username}/outbox                   — GET: paginated activities
/users/{username}/followers                — paginated collection
/users/{username}/following                — paginated collection
/users/{username}/pinned                   — paginated collection of pinned Models
/users/{username}/built                    — paginated collection of Built activities

/users/{username}/{model-slug}             — Model (latest version) + page
/users/{username}/{model-slug}/v/{n}       — specific version of a Model
/users/{username}/{model-slug}/versions    — collection of all versions

/activities/{id}                           — Activity by ID
/objects/{id}                              — Object by ID (Built, Remix, etc.)
/collections/{username}/{collection-slug}  — Collection

/.well-known/webfinger
/.well-known/nodeinfo
/.well-known/host-meta

/ipfs/{cid}                                — gateway: proxy from kubo
```

Slugs are immutable. Renames create a new URI; the old URI redirects (HTTP 301 + ActivityPub `Move` activity to followers).

---

## Appendix B — sample Model JSON-LD

```json
{
  "@context": [
    "https://www.w3.org/ns/activitystreams",
    "https://built.club/ns/v1"
  ],
  "type": ["Object", "Model"],
  "id": "https://built.club/users/leo/parametric-bracket/v/2",
  "url": "https://built.club/users/leo/parametric-bracket",
  "name": "Parametric L-bracket v2",
  "attributedTo": "https://built.club/users/leo",
  "published": "2026-05-15T10:00:00Z",
  "to": ["https://www.w3.org/ns/activitystreams#Public"],
  "cc": ["https://built.club/users/leo/followers"],
  "content": "<p>Adjustable L-bracket with configurable mounting hole pattern. M3-M6 supported.</p>",
  "summary": "Parametric L-bracket, M3-M6",
  "license": "CC-BY-SA-4.0",
  "format": "FCStd",
  "version": 2,
  "mainFile": {
    "type": "Link",
    "href": "ipfs://bafybeig...xyz",
    "mediaType": "application/x-freecad",
    "fileSize": 287453,
    "contentHash": "sha256:abc123..."
  },
  "thumbnail": {
    "type": "Image",
    "href": "ipfs://bafybeih...abc",
    "mediaType": "image/png"
  },
  "mirrors": [
    "https://built.club/files/bafybeig...xyz",
    "https://ipfs.io/ipfs/bafybeig...xyz"
  ],
  "parameters": {
    "schema": "https://built.club/ns/v1/ParameterSchema",
    "fields": [
      { "name": "armLength", "type": "number", "default": 50, "unit": "mm" },
      { "name": "holeDiameter", "type": "number", "default": 3, "unit": "mm" }
    ]
  },
  "tag": [
    { "type": "Hashtag", "name": "#parametric", "href": "https://built.club/tags/parametric" },
    { "type": "Hashtag", "name": "#bracket", "href": "https://built.club/tags/bracket" }
  ],
  "attachment": [
    {
      "type": "Image",
      "mediaType": "image/png",
      "url": "https://built.club/files/bafybeih...abc"
    }
  ]
}
```

Two URIs to notice: `id` is the immutable, version-specific identifier (what content-addressing references and what other instances cache); `url` is the canonical "latest" page humans visit. When v3 is published, a new `id` is minted, the `url` stays the same, and an `Update` activity fires.

The `attachment` field intentionally duplicates the thumbnail using an HTTPS gateway URL (not the `ipfs://` scheme). Mastodon doesn't speak IPFS natively and doesn't understand `thumbnail` on custom objects, but it does render `attachment` with an HTTPS image URL. Redundant fields like this are the price of graceful degradation, and it's a price worth paying.

---

*Draft v0.0. Living document. Push back on everything.*
