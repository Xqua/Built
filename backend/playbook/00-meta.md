# 00 — Playbook Meta

## What this playbook is

The playbook is the specification that code conforms to. It is not documentation that describes what code already does. Decisions are written here first; code follows. If the code and the playbook disagree, the code is wrong unless a deliberate playbook update has been made to reflect a justified change.

Each numbered file covers one concern. Files are short, opinionated, and actionable. Archive files (`_archive/`) contain inherited patterns from prior projects; carry them forward selectively and adapt them to Built's conventions.

---

## How sub-agents use this playbook

Before starting any work:
1. Read `00-meta.md` (this file).
2. Read every playbook file relevant to the area of work. When in doubt, read the adjacent ones too.
3. Read `11-review-checklist.md` before writing the first line of code.

When returning results, every sub-agent summary must include:
- **What was done** — what code was written, changed, or deleted.
- **What was decided** — any non-obvious choices made during implementation.
- **Deviations** — anything that departs from a playbook section, with the reason. If you deviated, say so explicitly.
- **Open questions** — anything that should be resolved before the next round or that should become a backlog item.

Cite playbook sections by file number and heading when they are the basis for a decision (e.g. "per `04-api-design.md § HTTP Signatures`").

---

## The review process

Every code round is reviewed by a dedicated review agent before work is accepted. The review agent checks the diff against `11-review-checklist.md` and the relevant playbook sections.

Work is not accepted until the review passes. "Passes" means no HIGH or CRITICAL findings remain open.

Playbook changes are deliberate, separate steps. If the review agent finds that code departs from the playbook and the departure is justified, the correct action is:

1. Finish the review with a finding that names the deviation.
2. Escalate to the orchestrator.
3. The orchestrator (or a dedicated update agent) amends the playbook in a separate step, with an explicit rationale.

Silent drift — where the playbook is quietly updated to match whatever the code happened to do — is forbidden.

---

## How to update the playbook

Only the orchestrator or a dedicated update agent touches playbook files. Implementation agents do not edit playbook files during a work round.

Update process:
1. Identify the section and the change needed.
2. State the rationale: what changed in understanding, what evidence supports the change.
3. Open questions go to `/backlog.md` first; they graduate to playbook entries only after the answer is settled.
4. Make the change in a dedicated step, separate from any code round.
5. The update is noted in the sub-agent summary for that step using the standard format above.

Playbook file names and section headings are stable identifiers. Rename them only when the concern they cover has genuinely changed scope.

---

## Out-of-scope handling

If work, a requirement, or a question falls outside the v0.1 scope defined below, write a concise entry to `/backlog.md` and move on. Do not implement, prototype, or design out-of-scope items. Do not leave TODOs in code for them.

### Explicitly out of scope for v0.1

- Frontend / Next.js (any UI work beyond confirming the API contract)
- Mobile experience
- Pluggable storage backends (S3, GitHub FS, local FS) — IPFS via kubo is mandatory and the only backend
- Bluesky bridge (Bridgy Fed) — v0.3+
- WebTorrent acceleration
- Meilisearch (Postgres FTS is sufficient for v0.1)
- Collection objects
- Build bounties / requests
- BOM tracking
- Diff view between model versions
- Foundation legal structure and governance tooling
- Instance operator dashboard
- Account migration / data portability flows
- Public REST API for third-party apps
- Anything not described in `maker-commons-spec-v0.md` sections 1–4 and Appendix A

---

## Domain decisions — locked

These values are fixed. Do not use placeholders, TBDs, or alternatives in any code, config, or spec output.

| Decision | Value |
|---|---|
| Reference instance domain | `built.xqua.org` |
| Demo instance A | `a.built.local` |
| Demo instance B | `b.built.local` |
| ActivityPub / JSON-LD namespace URI | `https://built.xqua.org/ns/v1` |

All JSON-LD `@context` arrays must reference `https://built.xqua.org/ns/v1` as the Built vocabulary context. All actor and object URIs in test fixtures and seed data use `built.xqua.org`. Local development uses `a.built.local` and `b.built.local` for two-instance federation testing.

**Spec domain mismatch — important for sub-agents:** The `maker-commons-spec-v0.md` source file uses `built.club` throughout in URI examples and JSON-LD context strings (e.g. `https://built.club/ns/v1`). The playbook domain (`built.xqua.org`) takes precedence over the spec. When reading `maker-commons-spec-v0.md`, sub-agents must mentally substitute `built.xqua.org` for `built.club` and `https://built.xqua.org/ns/v1` for `https://built.club/ns/v1` in all examples and context URIs. Never emit `built.club` in any code, config, fixture, or generated output. The spec will be updated once a permanent domain is acquired.
