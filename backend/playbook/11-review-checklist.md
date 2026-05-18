# 11 — Review Checklist

*Applied by the review sub-agent to every code round. Work against the diff only — do not re-read passing files. Answer each item yes/no. Any HIGH or CRITICAL finding blocks acceptance.*

---

## How to use this checklist

1. Obtain the diff for the round (`git diff main...HEAD` or equivalent).
2. Work through every item below in order.
3. For each item: search the changed lines for the forbidden pattern. If found, record a finding with severity, file, line, and the offending text.
4. When all items are checked, produce a findings summary. No HIGH or CRITICAL findings may remain open for work to be accepted.
5. LOW findings are advisory; record them but do not block.

Cite this file as `11-review-checklist.md § <Category> / <Item name>` in findings.

---

## ARCH — Architecture

### ARCH-1: Layer violation — wrong-direction import
**Check:** Any `import` in a changed file under `domain/` that references `application/`, `infrastructure/`, or `interface/`; any `import` in `application/` that references `infrastructure/` or `interface/`; any `import` in `infrastructure/` that references `application/` or `interface/`.
**Pass:** No changed file imports from a layer that sits outside its permitted set (see `01-architecture.md § Import rule table`).
**Severity:** CRITICAL

### ARCH-2: DI violation — direct instantiation in route handler
**Check:** Changed lines inside `interface/api/` that call a constructor for any repository class (e.g. `SQLAlchemyActorRepository(`) or any application service class (e.g. `ModelPublishingService(`) without going through `Depends()`.
**Pass:** Every repository and service received by a route handler arrives via a `Depends()` factory defined in `interface/dependencies/`.
**Severity:** CRITICAL

### ARCH-3: Business logic in interface layer
**Check:** Changed route handler bodies in `interface/api/` that contain `if`/`elif` branches encoding domain rules, calls to ORM models directly, or computation beyond: (a) extract and validate inputs, (b) call one use-case method, (c) call `session.commit()` or `commit_on_success`, (d) return the result.
**Pass:** Each changed route handler body does no more than the four permitted steps above.
**Severity:** HIGH

### ARCH-4: I/O import in domain layer
**Check:** Changed files under `domain/` for any of: `import sqlalchemy`, `from sqlalchemy`, `import httpx`, `from httpx`, `import asyncpg`, `from asyncpg`, `import aiofiles`, `from aiofiles`, `import redis`, `from redis`, `import arq`, `from arq`.
**Pass:** No changed file under `domain/` imports any I/O library.
**Severity:** CRITICAL

### ARCH-5: Interface layer directly imports infrastructure
**Check:** Any file under `interface/api/` or `interface/middleware/` that contains `from built.infrastructure.` imports (except imports that arrive through `interface/dependencies/` factories via `Depends()`).
**Pass:** No `interface/api/` or `interface/middleware/` file imports from `built.infrastructure.*` directly. All infrastructure access goes through `Depends()` factory functions in `interface/dependencies/`.
**Severity:** HIGH

---

## TYPE — Type safety

### TYPE-1: Missing return type annotation
**Check:** Any `def` or `async def` in a changed file that lacks a `->` return type annotation. Includes `__init__` (must annotate `-> None`), private methods, and test utilities.
**Pass:** Every function and method in changed files has an explicit return type annotation.
**Severity:** HIGH

### TYPE-2: Missing parameter type annotation
**Check:** Any function or method parameter in a changed file that has no type annotation. Excludes `self` and `cls`.
**Pass:** Every parameter (other than `self`/`cls`) in changed functions has an explicit type annotation.
**Severity:** HIGH

### TYPE-3: Forbidden `typing` capitalized aliases
**Check:** Changed files for any occurrence of `Optional[`, `Union[`, `List[`, `Dict[`, `Tuple[`, `Set[` as type annotations or in function signatures.
**Pass:** None of the above appear in any changed file. Use `X | None`, `X | Y`, `list[X]`, `dict[K, V]`, `tuple[X, Y]`, `set[X]` instead.
**Severity:** HIGH

### TYPE-4: Forbidden `typing` imports
**Check:** Changed files for `from typing import Optional`, `from typing import Union`, `from typing import List`, `from typing import Dict`, `from typing import Tuple`, `from typing import Set` (individually or as part of a multi-name import).
**Pass:** None of `Optional`, `Union`, `List`, `Dict`, `Tuple`, `Set` appear in any `from typing import ...` statement in changed files.
**Severity:** HIGH

### TYPE-5: Route return type / `response_model` mismatch
**Check:** Changed route handler decorators that declare `response_model=SomeSchema` where the function's `->` annotation is a different type (e.g. an ORM model class, `dict`, `Any`, or a different schema class).
**Pass:** The `->` return type annotation of every changed route handler exactly matches its `response_model` argument.
**Severity:** HIGH

---

## ASYNC — Async correctness

### ASYNC-1: `time.sleep(` in `src/`
**Check:** Changed files under `src/` for the literal string `time.sleep(`.
**Pass:** No occurrence found. Use `await asyncio.sleep()`.
**Severity:** CRITICAL

### ASYNC-2: Synchronous `def` for I/O in `infrastructure/` or `application/`
**Check:** Changed files under `infrastructure/` or `application/` for function definitions using plain `def` (not `async def`) where the body contains any of: `await`, database access patterns (`session.`, `db.`), HTTP calls (`client.`, `httpx.`), IPFS calls (`kubo.`), or file I/O (`open(`, `aiofiles.`).
**Pass:** Every method in `infrastructure/` or `application/` that performs I/O is declared `async def`.
**Severity:** CRITICAL

### ASYNC-3: `asyncio.create_task()` outside lifespan
**Check:** Changed files for `asyncio.create_task(` in any location other than inside the `lifespan` async context manager in `interface/app.py`.
**Pass:** All `asyncio.create_task(` calls in changed files appear only inside the `lifespan` function.
**Severity:** HIGH

### ASYNC-4: `BackgroundTasks.add_task()` with long-running work
**Check:** Changed files for `BackgroundTasks.add_task(` (or `.add_task(` on a variable typed as `BackgroundTasks`) where the callable argument is a loop, a service `.run()` method, or any function whose body contains a `while True` or `for` loop over an unbounded source.
**Pass:** All `BackgroundTasks.add_task()` calls in changed files pass only single-shot post-response callables (webhook ping, job enqueue, notification). No loop-running or session-owning callables.
**Severity:** HIGH

---

## ERR — Error handling

### ERR-1: Silent exception swallow
**Check:** Changed files for `except` clauses whose body is solely `pass`, or `except` clauses with no logging, no re-raise, and no meaningful return (e.g. the entire body is a `pass` or a `...`).
**Pass:** No `except` clause in changed files silently discards the exception without logging or re-raising.
**Severity:** CRITICAL

### ERR-2: Error hidden as falsy return in a data path
**Check:** Changed files for `except Exception` (or any broad catch) in repository or service methods whose body returns `None`, `False`, `[]`, `{}`, or `0` — making DB errors indistinguishable from "not found" or "empty" results.
**Pass:** No changed data-path method returns a falsy sentinel to signal an exception.
**Severity:** CRITICAL

### ERR-3: Broad catch swallows `HTTPException`
**Check:** Changed route handlers for `except Exception` blocks that raise a new `HTTPException` without first having an `except HTTPException: raise` clause above the broad catch.
**Pass:** Every broad `except Exception` in a changed route handler is preceded by `except HTTPException: raise` (or equivalent re-raise).
**Severity:** HIGH

### ERR-4: Background service missing rollback on exception
**Check:** Changed background service loop methods (any method whose name suggests a cycle: `_run`, `run`, `_cycle`, `_dispatch`, `_process`) for `except Exception` blocks that log the error but do not call `await session.rollback()` (or `await self._session.rollback()`).
**Pass:** Every `except` clause in a changed background service loop body calls `rollback()` on the session before completing.
**Severity:** CRITICAL

### ERR-5: `raise HTTPException` in domain or application layer
**Check:** Changed files under `domain/` or `application/` for `raise HTTPException`.
**Pass:** No `raise HTTPException` appears in any changed file under `domain/` or `application/`. HTTP exceptions belong exclusively in `interface/`.
**Severity:** HIGH

### ERR-6: Missing `from e` on exception chain
**Check:** Changed files for `raise HTTPException(` inside an `except` clause that does not end with `from e` (or `from exc`, `from err`, or whatever the caught variable is named).
**Pass:** Every `raise HTTPException(...)` inside an `except` clause in changed files is written as `raise HTTPException(...) from <caught_var>`.
**Severity:** LOW

---

## LOG — Logging

### LOG-1: `logging` module used instead of loguru
**Check:** Changed files under `src/` for `import logging` or `logging.getLogger(`.
**Pass:** No changed file imports the stdlib `logging` module. All logging uses `from loguru import logger`.
**Severity:** HIGH

### LOG-2: `print(` in `src/`
**Check:** Changed files under `src/` (excluding `tests/`) for `print(`.
**Pass:** No `print(` call in any changed non-test source file.
**Severity:** HIGH

### LOG-3: Structured fields embedded in f-string
**Check:** Changed files for `logger.info(f"...{variable}..."`, `logger.warning(f"...{variable}..."`, `logger.error(f"...{variable}..."`, etc., where a variable that would be a useful indexed field (ID, URL, status, count) is interpolated into the message string rather than passed as a keyword argument.
**Pass:** Log calls in changed files pass all indexable context as keyword arguments (`logger.info("...", field=value)`). F-strings are used only for message nouns inseparable from the text.
**Severity:** LOW

### LOG-4: Wrong log level for event type
**Check:** Changed files for: `logger.debug(` on application lifecycle events (startup, shutdown, service initialised) that should be `info`; `logger.info(` on non-fatal degraded-state conditions (delivery backoff, IPFS drift, secondary index failure) that should be `warning`; `logger.warning(` on fatal startup failures (DB unreachable, IPFS unreachable at boot) that should be `error`.
**Pass:** Log levels in changed files match the level guide in `02-conventions.md § Log level guide`.
**Severity:** LOW

### LOG-5: `logger.error(str(e))` in background loop without traceback
**Check:** Changed background service loop methods for `logger.error(` calls (including `logger.error(str(e)`) that do not capture the traceback — i.e. the call is `logger.error(...)` rather than `logger.exception(...)`.
**Pass:** Every unhandled exception log in a changed background loop uses `logger.exception(...)`, which captures the traceback automatically.
**Severity:** HIGH

---

## CFG — Configuration

### CFG-1: Falsy default on semantically required config field
**Check:** Changed files under `src/` (including `settings.py` or any `BaseSettings` subclass) for `Field(default="")` or `Field(default=None)` on a config field that is semantically required (database URL, secret key, instance domain, IPFS API URL, or any field whose absence would cause silent misbehaviour).
**Pass:** Semantically required fields use `Field(...)` (ellipsis, no default) so that a missing env var raises `ValidationError` at startup.
**Severity:** HIGH

### CFG-2: `os.getenv()` with default for secrets
**Check:** Changed files for `os.getenv("` (or `os.environ.get("`) where the variable name contains `SECRET`, `KEY`, `TOKEN`, `PASSWORD`, `DSN`, or `URL` — or any call that supplies a non-`None` fallback for a value that should come from validated settings.
**Pass:** No secret or infrastructure-address value is read via `os.getenv()` with a default in changed files. All such values come from the `settings` singleton.
**Severity:** HIGH

### CFG-3: Runtime fallback masking missing config
**Check:** Changed files for `settings.<field> or "fallback"`, `settings.<field> or <literal>`, `settings.<field> if settings.<field> else <literal>`, where `<field>` is not typed as `X | None`.
**Pass:** No changed file applies a runtime fallback to a non-optional settings field. Optional fields are typed `X | None` and guarded with `if settings.<field> is not None`.
**Severity:** HIGH

---

## TEST — Testing

### TEST-1: New capability without unit test
**Check:** Changed files that introduce a new domain entity, value object, use-case service, or infrastructure adapter, where the diff contains no corresponding new or updated test file under `tests/unit/`.
**Pass:** Every new domain entity, value object, use-case class, or infrastructure adapter added in the diff has at least one unit test covering its primary behaviour.
**Severity:** HIGH

### TEST-2: New external integration without integration test
**Check:** Changed files that introduce a new database query pattern, IPFS call, or outbound federation POST, where the diff contains no corresponding new or updated test file under `tests/integration/`.
**Pass:** Every new integration with an external system (database, IPFS, remote AP server) added in the diff has at least one integration test.
**Severity:** HIGH

### TEST-3: Coverage regression below threshold
**Check:** CI coverage report (or `pytest --cov` output in the diff artefacts) for: `domain/` + `application/` coverage below 100%; `infrastructure/` coverage below 90%.
**Pass:** Coverage in changed modules meets or exceeds the thresholds above.
**Severity:** HIGH

### TEST-4: Contract tests no longer green
**Check:** CI output for any failure in the `tests/contract/` suite (AP inbox/outbox contract, OpenAPI schema contract, HTTP Signature contract).
**Pass:** All contract tests pass with no skips or xfails introduced in this round.
**Severity:** CRITICAL

### TEST-5: Unexplained `pragma: no cover`
**Check:** Any `# pragma: no cover` in changed lines that lacks an inline comment explaining why the branch is unreachable.
**Pass:** Every `# pragma: no cover` is accompanied by a comment on the same line explaining the defensive branch (e.g., `# pragma: no cover — only reached if asyncio internals change`). Bare `# pragma: no cover` with no explanation fails.
**Severity:** HIGH

---

## FED — ActivityPub / Federation

### FED-1: Outbound federated POST missing HTTP Signature
**Check:** Changed files under `infrastructure/federation/` or `application/federation/` for `httpx` POST calls to remote AP inboxes that do not invoke the HTTP Signature signing helper before dispatching.
**Pass:** Every outbound POST to a remote inbox in changed files passes through the `HttpSignatureSigner` (or equivalent) before the request is sent.
**Severity:** CRITICAL

### FED-2: Inbox handler processes activity before signature verification
**Check:** Changed inbox handler code (typically `interface/api/inbox.py` and `application/federation/inbox.py`) for any path that calls a use-case method or mutates state before `await signature_verifier.verify(request)` (or equivalent) returns successfully.
**Pass:** Every changed inbox handler verifies the HTTP Signature and raises on failure before any activity processing begins.
**Severity:** CRITICAL

### FED-3: Custom AP object missing Mastodon-compat fallback fields
**Check:** Changed files that introduce or modify a custom ActivityPub object type (any class or dict that sets `"type"` to a non-standard value such as `"Model"`, `"Pin"`, `"Mirror"`, `"Built"`) for the presence of all five: (1) `"content"` field present, (2) `"attachment"` array with at least one entry using an HTTPS URL (not `ipfs://`), (3) `"tag"` array present, (4) for Model objects: `"type"` is an array including both `"Object"` and the custom type name, (5) for Remix and Built objects: `"inReplyTo"` field present pointing to the parent Model URI.
**Pass:** All five sub-checks pass for every new or modified AP Object type in changed files.
**Severity:** HIGH

### FED-4: Actor endpoint missing `publicKey` field
**Check:** Changed actor serialisation code (schemas, response builders, or fixtures) for actor JSON-LD objects that omit the `publicKey` field (containing `id`, `owner`, and `publicKeyPem`).
**Pass:** Every actor object produced by changed code includes a well-formed `publicKey` block.
**Severity:** CRITICAL

### FED-5: Inbox deduplication not implemented for new activity handler
**Check:** Changed inbox handler dispatch code that introduces a new `Activity.type` branch (e.g. a new `case ActivityType.X:` block) for the presence of an `Activity.id` deduplication check (database lookup or cache check) before processing.
**Pass:** Every new activity type handler introduced in the diff checks `Activity.id` against a seen-activities store before processing, and short-circuits if already seen.
**Severity:** HIGH

---

## IPFS — Content addressing and pin lifecycle

### IPFS-1: CID stored before pin recorded
**Check:** Changed code paths that publish a new model version or pin a model for any path that writes a `cid` value to the database before the `kubo.add()` call has returned successfully.
**Pass:** The CID is obtained from the `kubo.add()` response and only then persisted to the database. A failed `kubo.add()` must not leave a dangling CID row.
**Severity:** HIGH

### IPFS-2: `ipfs://` URI used as a DB-canonical or HTTP-response URL
**Check:** Changed files for any string literal `"ipfs://"` stored as a model URL, attachment URL, or any field returned directly in an HTTP response body (outside of a dedicated IPFS URI value object or logging statement).
**Pass:** No HTTP response body in changed files exposes a raw `ipfs://` URI to clients. All content URLs served over HTTP use the `/ipfs/{cid}` gateway path. Raw CID values are stored separately; the gateway URL is assembled at serialisation time.
**Severity:** HIGH

### IPFS-3: Model publish without IPFS add
**Check:** Changed model publish or version publish code paths that write a `ModelVersion` record without calling `kubo.add()` and recording the returned CID.
**Pass:** Every changed code path that creates a `ModelVersion` calls `kubo.add()` and stores the resulting CID before committing the version record.
**Severity:** CRITICAL

### IPFS-4: Unpin without tombstone / deletion guard
**Check:** Changed code that calls `kubo.unpin()` without first verifying that the model version is deleted or retired (i.e. unpinning an active, published version).
**Pass:** `kubo.unpin()` is only called in changed code when the model version has been marked deleted or when the user has explicitly removed the pin via the `Pin`/`Unpin` activity flow.
**Severity:** HIGH

---

## API — OpenAPI / SDK

### API-1: `openapi.json` drift
**Check:** If a committed `openapi.json` (or `openapi.yaml`) is included in the diff, compare its content against what FastAPI would generate from the current router state. Flag any endpoint, schema, or field present in one but not the other.
**Pass:** The committed spec file matches what `app.openapi()` would return, or no committed spec file exists (spec is generated at runtime).
**Severity:** HIGH

### API-2: New endpoint missing required decorator fields
**Check:** Changed route handler decorators in `interface/api/` for the presence of all four: `response_model=`, `status_code=`, `summary=`, `tags=`.
**Pass:** Every new or modified route handler decorator in changed files includes all four fields.
**Severity:** HIGH

### API-3: SDK not regenerated after spec change
**Check:** If the diff includes changes to any route handler, request schema, or response schema, look for a corresponding change to the generated SDK directory (e.g. `sdk/` or `client/`). If the SDK directory exists and shows no changes despite schema-affecting route changes, flag it.
**Pass:** If the project includes a generated SDK, it is regenerated in the same round as any spec-affecting change.
**Severity:** HIGH

### API-4: Hand-rolled fetch bypassing SDK wrapper
**Check:** Any file outside `sdk/typescript/src/` that calls `client.GET(`, `client.POST(`, `fetch(`, or `axios.` directly against Built API endpoints.
**Pass:** No caller outside `sdk/typescript/src/` calls the raw openapi-fetch client. All API calls go through named wrapper functions exported from `@built/client`.
**Severity:** HIGH (enforced by ESLint rule in Phase 5; flagged by review checklist in all phases)

### API-5: Error response schemas missing from endpoint docs
**Check:** Changed route handlers for `HTTPException` raises (4xx, 5xx) that have no corresponding `responses={4xx: {"model": ErrorSchema}}` entry in the decorator.
**Pass:** Every non-200 status code explicitly raised in a changed route handler is declared in the decorator's `responses` dict with a schema.
**Severity:** LOW

---

## REPO — Repository / commit discipline

### REPO-1: `commit()` inside repository method
**Check:** Changed files under `infrastructure/db/repositories/` for `await session.commit()` or `await self._session.commit()` or `await db.commit()`.
**Pass:** No `commit()` call appears in any changed repository file. Repositories use `flush()` and `refresh()` only. Background service loop methods are a **permitted exception** — they own their sessions and must `commit()` after processing a batch. The check applies to repository methods and service methods called from route handlers, not to background service loop bodies.
**Severity:** HIGH

### REPO-2: `flush()` or `refresh()` in a route handler
**Check:** Changed files under `interface/api/` for `await session.flush()`, `await db.flush()`, `await session.refresh(`, or `await db.refresh(`.
**Pass:** No `flush()` or `refresh()` call appears in any changed route handler. These belong in repository methods.
**Severity:** HIGH

### REPO-3: Repository create method returns without `flush()`
**Check:** Changed repository methods whose name begins with `create`, `save`, `add`, or `insert` for any return path that does not call `await self._session.flush()` before returning the ORM object.
**Pass:** Every changed repository creation method calls `flush()` (and `refresh()`) before returning, ensuring callers receive an object with all DB-generated fields populated.
**Severity:** HIGH

### REPO-4: Background service missing rollback on exception
**Check:** Any `except Exception` block in a background service loop method that calls `session.commit()` in the try body but does not call `await session.rollback()` in the except body.
**Pass:** Every background service loop with a `session.commit()` has a corresponding `await session.rollback()` in its exception handler.
**Severity:** HIGH

---

## SCOPE — v0.1 scope boundaries

### SCOPE-1: Frontend / mobile dependency in backend code
**Check:** Changed files under `src/` for any import of or reference to: `next`, `react`, `vue`, `expo`, `react-native`, `@bluesky`, `@atproto`, `bridgy-fed`, or any mobile or frontend framework package name.
**Pass:** No changed backend file references frontend, mobile, or Bluesky bridge dependencies.
**Severity:** CRITICAL

### SCOPE-2: Pluggable storage abstraction introduced
**Check:** Changed files for introduction of an abstract storage interface, an S3 adapter, a GitHub FS adapter, a local-filesystem storage adapter, or any storage backend other than the kubo IPFS client at `infrastructure/ipfs/kubo.py`.
**Pass:** The only storage backend in changed files is the existing kubo IPFS client. No new storage abstraction layer is introduced.
**Severity:** HIGH

---

## CI — Continuous integration gates

### CI-1: ruff and mypy CI gates
**Check:** Verify that the CI configuration (look for any CI config file, `Makefile`, or `pyproject.toml` scripts section) includes steps for `ruff check src/`, `ruff format --check src/`, and `mypy --strict src/built/`.
**Pass:** All three commands are present in CI. A PR that would cause `mypy --strict` to fail is rejected regardless of whether TYPE-1 through TYPE-5 individually pass.
**Severity:** HIGH

---

## Findings format

Each finding must include:

| Field | Content |
|---|---|
| ID | Checklist item (e.g. `ARCH-1`) |
| Severity | CRITICAL / HIGH / LOW |
| File | Absolute path to the file |
| Line(s) | Line number(s) from the diff |
| Excerpt | The offending line(s), verbatim |
| Resolution | What must change for this finding to be cleared |

A round passes when zero CRITICAL and zero HIGH findings remain open.
