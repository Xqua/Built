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

## NLnet funding
February 1, 2026 deadline passed. Next round TBD. Not blocking development.
Apply after v0.1 demo is working — with a working demo, not a pitch.
