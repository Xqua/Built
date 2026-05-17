# 10 — OpenAPI Spec and TypeScript SDK

*Defines the full lifecycle of the machine-readable API contract: how the spec is generated, committed, and kept honest; how the TypeScript SDK is produced from it; and how the SDK is the only sanctioned way for frontend and external clients to call the API.*

---

## 1. Chosen toolchain

**Decision: `openapi-typescript` (7.x) + `openapi-fetch` (0.17.x)**

`openapi-typescript` generates zero-runtime TypeScript type definitions directly from `openapi.json`. `openapi-fetch` is a 6 kB fetch wrapper that consumes those types, providing full type-safety on request params, request bodies, and response shapes without adding a framework or a code generation runtime to the production bundle.

Both packages live in the `openapi-ts` monorepo (`github.com/openapi-ts/openapi-typescript`), are co-released, and reached version 7 / 0.17 in February 2025 with active maintenance continuing through the research date (May 2026). The monorepo structure means they stay in lock-step.

### Why not the alternatives

| Tool | Why rejected |
|---|---|
| `hey-api/openapi-ts` | Active (released 2026-05-04, used by Vercel and PayPal), but has produced 15 breaking changes in a single release and recently went ESM-only without a deprecation window. The 0.x version contract means any patch can break. Too volatile for a pinned SDK that external clients depend on. |
| `orval` | Generates React Query / SWR hooks as first-class output. Built's SDK (`@built/client`) is consumed by a frontend that does not yet exist (Phase 5) and by external CLI tools. Coupling the SDK to a UI framework this early creates a split: web clients get hooks, CLI clients get none, and the hook surface duplicates every endpoint. Reject until Phase 5 has a firm framework decision. |
| `kiota` (Microsoft) | Requires a .NET or Go runtime to run the generator. Produces a client with required runtime bundle packages (`@microsoft/kiota-abstractions`). Heavyweight for an 18-endpoint API. The bundle overhead is unjustified. |

### Version pins

```jsonc
// sdk/typescript/package.json (devDependencies)
"openapi-typescript": "7.13.0",

// sdk/typescript/package.json (dependencies)
"openapi-fetch": "0.17.0"
```

Pin exact versions (no `^`, no `~`). The spec generation and the types must agree precisely; a minor semver bump in `openapi-typescript` that changes a type shape would produce a drift that the CI check would not catch until a regeneration is run. Bump versions deliberately in a separate PR that includes a regeneration and a review of the diff.

---

## 2. Content negotiation — known limitation and mitigation

Built's API returns different shapes from the same path depending on the `Accept` header (`application/activity+json` → AP JSON-LD, `application/json` → plain JSON). OpenAPI 3.1 models this with multiple entries under the `content` key of a response object. `openapi-typescript` generates a union of all content-type shapes for a given status code.

The limitation: `openapi-fetch` cannot narrow the response type at compile time based solely on the `Accept` header value passed at call time. The caller receives the union and must narrow manually.

**Mitigation — named wrapper functions in the SDK:**

Each content-negotiated endpoint gets two named functions in `sdk/typescript/src/clients/`:

```typescript
// Example: actor profile endpoint
export async function getActorJson(username: string) {
  const { data, error } = await client.GET("/users/{username}", {
    params: { path: { username } },
    headers: { Accept: "application/json" },
    parseAs: "json",
  });
  // narrow to the application/json branch of the union
  return { data: data as ActorJsonResponse | undefined, error };
}

export async function getActorActivityPub(username: string) {
  const { data, error } = await client.GET("/users/{username}", {
    params: { path: { username } },
    headers: { Accept: "application/activity+json" },
    parseAs: "json",
  });
  return { data: data as ActorActivityPubResponse | undefined, error };
}
```

No caller outside `sdk/typescript/src/` may call `client.GET` / `client.POST` directly. Raw `openapi-fetch` calls are an internal detail. The named functions are the public API surface of `@built/client`.

**Committed vs generated — important distinction:** The named wrapper functions in `src/clients/` are hand-authored, committed code — they are the solution to the content-negotiation limitation. The generated types in `src/schema.d.ts` are gitignored and produced fresh in CI. This means code review sees the wrapper functions (authored intent) but not the raw generated types (mechanical output). If the generated types change shape in a breaking way, it will surface as a TypeScript compile error in the wrapper functions or smoke tests, not as a diff in `schema.d.ts`.

---

## 3. `openapi.json` lifecycle

### FastAPI configuration for a complete spec

The FastAPI app factory in `src/built/interface/app.py` must produce a spec that includes all tags, all schemas, and all error response bodies. The minimum required configuration:

```python
from fastapi import FastAPI
from fastapi.openapi.utils import get_openapi

def create_app() -> FastAPI:
    app = FastAPI(
        title="Built API",
        version="0.1.0",
        description="Federated parametric CAD commons — ActivityPub + IPFS",
        servers=[{"url": "https://built.xqua.org", "description": "Reference instance"}],
        # Do not suppress any tags or routes
    )
    # ... register routers and middleware ...
    return app
```

Every router must declare `tags=["<resource>"]` on registration. Every route handler must declare `responses=` for non-2xx status codes. A 422 response body (Pydantic validation error) is injected automatically by FastAPI and must not be suppressed. A 404 for missing resources and 403 for permission failures must be documented explicitly:

```python
@router.get(
    "/users/{username}",
    response_model=ActorResponse,
    responses={
        404: {"model": ProblemDetail, "description": "Actor not found"},
        406: {"model": ProblemDetail, "description": "Unsupported Accept type"},
    },
    tags=["actors"],
)
async def get_actor(...) -> ActorResponse:
    ...
```

`ProblemDetail` is a shared Pydantic schema in `interface/schemas/errors.py` matching RFC 7807 (`type`, `title`, `status`, `detail`).

### Generating and committing `openapi.json`

`scripts/generate_openapi.py` exports the spec to `openapi.json` at the repo root without running a live server:

```python
#!/usr/bin/env python3
"""Generate openapi.json from the FastAPI app without starting a server.

Usage: python scripts/generate_openapi.py
"""
import json
import sys
from pathlib import Path

# Ensure the src/ package is importable
sys.path.insert(0, str(Path(__file__).parent.parent / "src"))

from built.interface.app import create_app

app = create_app()
spec = app.openapi()

output = Path(__file__).parent.parent / "openapi.json"
output.write_text(json.dumps(spec, indent=2, sort_keys=True) + "\n")
print(f"Wrote {output}")
```

`sort_keys=True` ensures deterministic output so that diff noise from key reordering does not produce false positives in the drift check.

`openapi.json` is a **committed file**. It lives at the repo root and is tracked by git. The committed spec is the source of truth for SDK generation. It is not generated on-the-fly during SDK generation; the committed version is used.

### Drift

**Drift** means the `openapi.json` committed to the repo does not match what `scripts/generate_openapi.py` would produce if run against the current Python code. Drift indicates that a developer changed an endpoint, added a schema field, or modified an error response without regenerating the spec.

Drift is detected in CI by running the generator and comparing the output to the committed file:

```bash
python scripts/generate_openapi.py
git diff --exit-code openapi.json
```

If `git diff --exit-code` returns non-zero, the job fails with a message like:

```
openapi.json is out of date. Run `python scripts/generate_openapi.py` and commit the result.
```

Developers are expected to regenerate locally before pushing any PR that changes a route, schema, or error response.

---

## 4. SDK generation pipeline

### Directory structure

```
sdk/typescript/
├── package.json          # @built/client; openapi-typescript + openapi-fetch deps
├── tsconfig.json         # strict, ESM, target ES2022
├── openapi-ts.config.ts  # openapi-typescript config (see below)
├── .gitignore            # ignores schema.d.ts and all of src/generated/
├── src/
│   ├── schema.d.ts       # GITIGNORED — generated at CI time; do not commit
│   ├── client.ts         # createClient() wired to the generated types; re-exported
│   ├── clients/          # COMMITTED — hand-authored wrapper functions
│   │   ├── actors.ts     # named wrapper functions for /users/* endpoints
│   │   ├── models.ts     # named wrapper functions for model CRUD endpoints
│   │   ├── search.ts     # named wrapper functions for /search
│   │   └── federation.ts # named wrapper functions for inbox/outbox/well-known
│   └── index.ts          # public re-exports; the only file external consumers import
└── tests/
    └── smoke.test.ts     # SDK smoke tests (see §6) — COMMITTED
```

**What is committed vs generated:**
- **Committed (authored):** `openapi-ts.config.ts`, `client.ts`, all files under `src/clients/`, `index.ts`, `tests/smoke.test.ts`, and all configuration files.
- **Gitignored (generated):** `src/schema.d.ts` and any files under `src/generated/`. These are produced by `npm run generate` in CI and must not be committed. The generation step fails loudly if the spec is invalid, which is the drift detection mechanism for the TypeScript layer.

### `openapi-ts.config.ts`

```typescript
import { defineConfig } from "openapi-typescript";

export default defineConfig({
  input: "../../openapi.json",      // repo-root committed spec
  output: "./src/schema.d.ts",
  exportType: true,                 // export all schema types by name
  pathParamsAsTypes: true,          // /users/{username} → { username: string }
  alphabetize: true,                // deterministic output
  emptyObjectsUnknown: true,        // FastAPI empty dicts → Record<string, unknown>
  defaultNonNullable: false,        // do not strip | undefined; keep nullable explicit
});
```

### Exact commands

```bash
# 1. Generate types from the committed spec
npx openapi-typescript ../../openapi.json --output src/schema.d.ts \
  --export-type --path-params-as-types --alphabetize

# 2. Lint the generated file and hand-written wrappers
npx tsc --noEmit

# 3. Build (CJS + ESM dual output)
npm run build

# 4. Smoke tests
npm test
```

These four commands run in order. A failure in any step blocks the next.

### `package.json` scripts

```json
{
  "name": "@built/client",
  "version": "0.1.0",
  "scripts": {
    "generate": "openapi-typescript ../../openapi.json --output src/schema.d.ts --export-type --path-params-as-types --alphabetize",
    "typecheck": "tsc --noEmit",
    "build": "tsc --project tsconfig.build.json",
    "test": "node --experimental-vm-modules node_modules/.bin/jest",
    "prepublishOnly": "npm run generate && npm run typecheck && npm run build && npm run test"
  },
  "dependencies": {
    "openapi-fetch": "0.17.0"
  },
  "devDependencies": {
    "openapi-typescript": "7.13.0",
    "typescript": "5.4.5",
    "@types/node": "20.x",
    "jest": "29.x",
    "@jest/globals": "29.x"
  }
}
```

---

## 5. SDK smoke tests

Smoke tests live in `sdk/typescript/tests/smoke.test.ts`. They test against a **mock server** — not a live Built instance. The mock uses `openapi-fetch`'s built-in middleware interception pattern; no separate HTTP server is needed:

```typescript
import { describe, it, expect, beforeEach } from "@jest/globals";
import createClient from "openapi-fetch";
import type { paths } from "../src/schema.d.ts";
import { getActorJson } from "../src/clients/actors.js";

describe("SDK smoke: actors", () => {
  it("GET /users/{username} returns a typed actor", async () => {
    // Override fetch globally for this test
    global.fetch = async (_input, _init) =>
      new Response(
        JSON.stringify({ id: "https://built.xqua.org/users/alice", type: "Person", username: "alice" }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      ) as Response;

    const { data, error } = await getActorJson("alice");
    expect(error).toBeUndefined();
    expect(data?.username).toBe("alice");
  });

  it("404 produces typed error, not a thrown exception", async () => {
    global.fetch = async () =>
      new Response(
        JSON.stringify({ type: "about:blank", title: "Not Found", status: 404, detail: "No such actor" }),
        { status: 404, headers: { "Content-Type": "application/problem+json" } }
      ) as Response;

    const { data, error } = await getActorJson("nobody");
    expect(data).toBeUndefined();
    expect(error).toBeDefined();
  });
});
```

Smoke tests must not make real network calls. They verify: (a) the named wrapper functions are importable and callable, (b) the TypeScript types compile correctly, (c) happy-path responses return typed `data`, (d) error responses return typed `error` without throwing.

---

## 6. Breaking change policy

### What counts as breaking

| Change | Breaking | Action required |
|---|---|---|
| Endpoint removed | Yes | Major bump (`1.0.0 → 2.0.0`) |
| Required request field added | Yes | Major bump |
| Required response field removed | Yes | Major bump |
| Schema renamed | Yes | Major bump |
| Optional request field added | No | Minor bump |
| Optional response field added | No | Minor bump |
| Error response documented more precisely | No | Patch bump |
| Path parameter renamed | Yes | Major bump |
| Status code changed (e.g. 200 → 201) | Yes | Major bump |

### Automatic detection

After every `openapi.json` regeneration, the CI job runs `openapi-diff` (or equivalent) to classify changes. The tool is invoked as:

```bash
npx @openapitools/openapi-diff \
  openapi.json.prev \
  openapi.json \
  --fail-on-incompatible
```

`openapi.json.prev` is the version from the base branch. If `--fail-on-incompatible` exits non-zero, the PR must include a major version bump in `sdk/typescript/package.json` and a `CHANGELOG.md` entry in `sdk/typescript/`.

If the diff is compatible (additions only), a minor or patch bump is sufficient.

### SDK versioning is independent of the backend version

The API is not path-versioned in v0.1. Breaking changes are tracked via the SDK's semver version. Path versioning may be introduced in a future major version. The SDK package version (`@built/client@1.x`) tracks the spec contract, and each major SDK bump must correspond to a documented incompatible spec change.

---

## 7. CI job

The following steps run on every push to any branch that touches `src/built/interface/`, `openapi.json`, or `sdk/typescript/`.

```yaml
# .github/workflows/openapi-sdk.yml (descriptive — adapt to actual CI runner)

jobs:
  openapi-and-sdk:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
        with:
          fetch-depth: 2   # need HEAD~1 for diff comparison

      # ── Step 1: Python environment ──────────────────────────────────────────
      - uses: actions/setup-python@v5
        with: { python-version: "3.12" }
      - run: pip install -e ".[dev]"
        working-directory: .

      # ── Step 2: Regenerate spec and check for drift ──────────────────────────
      - name: Regenerate openapi.json
        run: python scripts/generate_openapi.py

      - name: Fail on spec drift
        run: |
          if ! git diff --exit-code openapi.json; then
            echo "::error::openapi.json is out of date."
            echo "Run: python scripts/generate_openapi.py"
            echo "Then commit the result alongside the API change."
            exit 1
          fi

      # ── Step 3: Detect breaking changes (PR only) ───────────────────────────
      - name: Save previous spec for diff
        if: github.event_name == 'pull_request'
        run: git show HEAD~1:openapi.json > /tmp/openapi.prev.json || echo "{}" > /tmp/openapi.prev.json

      - name: Check for breaking changes
        if: github.event_name == 'pull_request'
        run: |
          npx @openapitools/openapi-diff \
            /tmp/openapi.prev.json \
            openapi.json \
            --fail-on-incompatible
        continue-on-error: false

      # ── Step 4: Node environment ─────────────────────────────────────────────
      - uses: actions/setup-node@v4
        with:
          node-version: "20"
          cache: "npm"
          cache-dependency-path: sdk/typescript/package-lock.json
      - run: npm ci
        working-directory: sdk/typescript

      # ── Step 5: Regenerate SDK types from committed spec ─────────────────────
      # schema.d.ts is gitignored; CI generates it fresh every run.
      # Drift in the TypeScript layer is caught indirectly: if openapi.json
      # has drifted (step 2), the job already failed. If generation itself
      # fails (invalid spec), npm run generate exits non-zero and blocks here.
      - name: Generate TypeScript types
        run: npm run generate
        working-directory: sdk/typescript

      # ── Step 6: Typecheck ────────────────────────────────────────────────────
      - name: TypeScript type check
        run: npm run typecheck
        working-directory: sdk/typescript

      # ── Step 7: Build ────────────────────────────────────────────────────────
      - name: Build SDK
        run: npm run build
        working-directory: sdk/typescript

      # ── Step 8: Smoke tests ──────────────────────────────────────────────────
      - name: SDK smoke tests
        run: npm test
        working-directory: sdk/typescript
```

All steps must pass. A failure at any step blocks merge. The drift check (step 2) ensures `openapi.json` is always in sync with the FastAPI source. The type generation step (step 5) ensures the spec is valid and can produce types; because `schema.d.ts` is gitignored, no committed-vs-generated comparison is needed for the TypeScript layer.

---

## 8. Usage contract

**`@built/client` is the only sanctioned way to call the Built API from any frontend or external TypeScript/JavaScript code. Hand-rolled `fetch` calls to Built API endpoints in frontend code are a playbook violation.**

This is enforced at two levels:

### ESLint rule (recommended)

Add an `no-restricted-syntax` rule to the frontend's `.eslintrc` that forbids `fetch(` calls whose URL string contains `/users/`, `/search`, `/activities/`, or `/objects/`:

```json
{
  "rules": {
    "no-restricted-syntax": [
      "error",
      {
        "selector": "CallExpression[callee.name='fetch']",
        "message": "Do not call fetch() directly. Import from @built/client instead."
      }
    ]
  }
}
```

The rule is intentionally broad: any `fetch(` call in the frontend will trigger it, forcing the developer to either use the SDK or add a documented exception with a comment explaining why the SDK cannot be used.

### Code review

The review checklist (`11-review-checklist.md`) includes an explicit item: **no bare `fetch` or `axios` calls to Built API paths in any file outside `sdk/typescript/src/`**. This item is rated HIGH severity. A PR that introduces a hand-rolled API call without an explicit playbook update authorising it must not be merged.

### Exception process

If a use case genuinely cannot be served by `@built/client` (e.g. a streaming response that the SDK cannot model), the correct path is:

1. File a playbook update proposal in `backlog.md`.
2. Extend the SDK to support the use case.
3. Use the extended SDK.

Do not bypass the SDK. Do not add a `// eslint-disable` comment. Extend the SDK.

---

## Open questions

All open questions for this file are resolved.

1. **`openapi-diff` tool selection** — *Resolved.* Use `@openapitools/openapi-diff`, the standard tool from the OpenAPI Initiative. It is `npx`-runnable without a global install and produces exit codes compatible with `--fail-on-incompatible`. Pin the version in CI (e.g. `npx @openapitools/openapi-diff@2.1.0 ...`) so the diff behaviour is reproducible across runs.

2. **`@built/client` publication target** — *Resolved.* Publish to the npm public registry under the `@built` scope. During v0.1 development, use `npm pack` and install the resulting tarball locally to test consuming-project integration without a registry push. CI publishes on tagged releases only (e.g. a `release/sdk/v*` tag triggers the publish step); pushes to non-tagged branches do not publish.

3. **`schema.d.ts` committed or gitignored** — *Resolved.* Generated files (`schema.d.ts` and all files under `sdk/typescript/src/generated/`) are **gitignored**. Only the generation script, the hand-authored wrapper functions (`sdk/typescript/src/clients/`), and the smoke test file are committed. CI regenerates on every push and fails if the generation step fails. Drift is caught by comparing the committed `openapi.json` spec file against the live FastAPI output — not by comparing the generated TypeScript output.
