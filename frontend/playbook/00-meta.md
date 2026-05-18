# 00 — Playbook Meta

## What this playbook is

The playbook is the specification that code conforms to. It is not documentation
that describes what code already does. Decisions are written here first; code
follows. If the code and the playbook disagree, the code is wrong unless a
deliberate playbook update has been made to reflect a justified change.

Each numbered file covers one concern. Files are short, opinionated, and
actionable. Archive files (`_archive/`) contain inherited patterns from a prior
Next.js project; carry them forward selectively and adapt them to Built's
conventions. What to discard: anything Prisma/Drizzle-specific, `api-layers.md`,
`api-routes.md`, `models.md`, `prisma-baseline-plan.md`, `prisma-shapes.md`.

---

## The goal

> A stranger opens Built on their phone, understands it in 10 seconds, signs up
> with GitHub, publishes their first FCStd model, and shares the URL — without
> ever seeing the words *instance*, *federation*, or *IPFS*.

Every screen, copy string, and flow is evaluated against that sentence.

---

## Domain vocabulary — locked

These terms are fixed. Use them in code, copy, component names, and variable
names. Do not substitute alternatives.

| Use | Never use |
|---|---|
| `publish` (primary CTA) | `upload` as primary CTA |
| `remix` | fork, copy, duplicate |
| `build` | create, make, fabricate |
| `pin` | save, star, bookmark |
| `actor` | user, account, member |
| `model` | file, asset, thing |

**Build counts** use the verb form: "12 people have built this." Never "12
builds" as a noun phrase in UI copy.

---

## SDK rule

Every interaction with the backend goes through `@built/client`. Hand-rolled
`fetch` calls to Built API endpoints are a playbook violation. An ESLint rule
enforces this; CI will fail if the rule is violated. The only exceptions are
calls to third-party services that `@built/client` intentionally does not wrap
(e.g. GitHub OAuth redirect, Sentry).

---

## How sub-agents use this playbook

Before starting any work:

1. Read `00-meta.md` (this file).
2. Read every playbook file relevant to the area of work. When in doubt, read
   adjacent files too.
3. Read `11-review-checklist.md` before writing the first line of code.
4. Read relevant `_archive/` files for patterns — but apply judgment; discard
   anything listed above under "What to discard."

When returning results, every sub-agent summary must include:

- **What was done** — what code was written, changed, or deleted.
- **What was decided** — any non-obvious choices made during implementation.
- **Deviations** — anything that departs from a playbook section, with the
  reason. If you deviated, say so explicitly.
- **Open questions** — anything that should be resolved before the next round or
  that should become a backlog item.

Cite playbook sections by file number and heading when they are the basis for a
decision (e.g. "per `03-components.md § Server vs Client boundary`").

---

## The review process

Every code round is reviewed by a dedicated review agent before work is
accepted. The review agent checks the diff against `11-review-checklist.md` and
the relevant playbook sections.

Work is not accepted until the review passes. "Passes" means no HIGH or CRITICAL
findings remain open.

Playbook changes are deliberate, separate steps. If the review agent finds that
code departs from the playbook and the departure is justified, the correct action
is:

1. Finish the review with a finding that names the deviation.
2. Escalate to the orchestrator.
3. The orchestrator (or a dedicated update agent) amends the playbook in a
   separate step, with an explicit rationale.

Silent drift — where the playbook is quietly updated to match whatever the code
happened to do — is forbidden.

---

## How to update the playbook

Only the orchestrator or a dedicated update agent touches playbook files.
Implementation agents do not edit playbook files during a work round.

Update process:

1. Identify the section and the change needed.
2. State the rationale: what changed in understanding, what evidence supports the
   change.
3. Open questions go to `frontend/backlog.md` first; they graduate to playbook
   entries only after the answer is settled.
4. Make the change in a dedicated step, separate from any code round.
5. The update is noted in the sub-agent summary for that step using the standard
   format above.

Playbook file names and section headings are stable identifiers. Rename them
only when the concern they cover has genuinely changed scope.

---

## Out-of-scope handling

If work, a requirement, or a question falls outside the v0.1 scope defined
below, write a concise entry to `frontend/backlog.md` and move on. Do not
implement, prototype, or design out-of-scope items. Do not leave TODOs in code
for them.

### Explicitly out of scope for v0.1

- Native mobile apps (iOS / Android)
- PWA / offline mode
- WebSockets — use polling instead
- Server-side FCStd manipulation — the model viewer is purely client-side
- Bluesky bridge UI (v0.3+)
- Anything not directly serving the 8-step stranger demo described in the goal
  above
