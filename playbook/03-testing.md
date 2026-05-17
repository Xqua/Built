# 03 — Testing

## Framework

pytest + pytest-asyncio. asyncio mode is set to `auto` in `pyproject.toml`:

```toml
[tool.pytest.ini_options]
asyncio_mode = "auto"
```

All test functions are async by default. Synchronous tests are the exception and must have a comment explaining why they cannot be async. pytest-cov is used for coverage measurement; `coverage.py` is the backend.

---

## Coverage gates

| Layer | Line coverage | Branch coverage |
|---|---|---|
| `domain/` | 100% | 100% |
| `application/` | 100% | 100% |
| `infrastructure/` | ≥90% | ≥90% |

The `infrastructure/` gap is intentional: real failure paths (connection drops, kubo node unavailable, Postgres constraint violations under contention) are exercised by integration tests against live services, not by mocks. Unit mocks cannot faithfully reproduce those paths; integration tests can. The 10% budget is reserved for exactly those branches.

Coverage is enforced in CI. A pull request is blocked from merging if any threshold is not met.

`# pragma: no cover` is permitted only for branches that are structurally unreachable in correct execution (e.g., a `raise AssertionError` guarding an invariant that Python itself enforces). Every use must have an inline comment of the form:

```python
# pragma: no cover — unreachable: <reason>
```

No other use of `# pragma: no cover` is accepted. The review checklist treats unexplained pragmas as a HIGH finding.

---

## Three suites

### Unit (`tests/unit/`)

**Purpose:** Verify domain logic and application use cases in complete isolation. No real I/O of any kind.

**Location:** `tests/unit/`. Mirrors the source tree: `tests/unit/domain/`, `tests/unit/application/`.

**Fixture strategy:** Mock at the infrastructure boundary using `unittest.mock.AsyncMock` and `MagicMock`. Repository interfaces, the federation client, and the kubo client are replaced with doubles. Doubles must implement the same interface as the real adapters; type-check them with `isinstance` assertions where the interface is a Protocol.

**Must:**
- Run in under 5 seconds total.
- Require no Docker, no network, no filesystem access beyond in-memory state.
- Cover every branch of every domain rule and every application use case.
- Assert on domain invariants directly (e.g., a Model without a `content_hash` must not be constructable).
- Use parametrize liberally for equivalence classes.

**Must not:**
- Import from `infrastructure/` except to reference the interface (Protocol) types.
- Start any subprocess.
- Touch `asyncio.sleep` with real durations — use `AsyncMock` or patch time.

---

### Integration (`tests/integration/`)

**Purpose:** Verify that infrastructure adapters behave correctly against real services. Catch query bugs, ORM mapping errors, migration drift, and kubo API surface changes.

**Location:** `tests/integration/`. Mirrors the source tree: `tests/integration/infrastructure/`.

**Services:** real Postgres + real kubo. Both are spun up via `testcontainers-python`. **Recommendation: use `testcontainers-python` rather than `pytest-docker`.** Rationale: testcontainers manages container lifecycle inside the test process with no external `docker-compose` file required, gives per-test or per-session scope through standard pytest fixtures, and produces cleaner teardown on failure. pytest-docker requires a separate compose file, is harder to parameterize, and has historically had teardown reliability issues on CI. testcontainers is the right default; pytest-docker is acceptable only if a specific operator constraint prevents it.

**Mark:** `@pytest.mark.integration`. Integration tests are excluded from the default test run (`pytest -m "not integration"`). CI runs them in a dedicated job.

**Fixture strategy:**
- Session-scoped `postgres_container` and `kubo_container` fixtures start the containers once per test session and yield the connection strings.
- Function-scoped `db_session` fixture creates a transaction and rolls it back after each test (no persistent state between tests).
- Alembic migrations run once at session start against the integration Postgres before any test executes. If migrations fail, the session aborts immediately.

**Must:**
- Run each SQLAlchemy query against a real Postgres instance, not SQLite.
- Verify that all Alembic migrations apply cleanly from a blank schema (`alembic upgrade head`) and generate no errors.
- Verify that the kubo client can `add`, `pin`, `cat`, and `unpin` a real file through the HTTP API.
- Cover at least one real failure path per adapter: connection refused, CID not found, duplicate primary key.
- Test the full stack for key flows: an HTTP request through FastAPI → application layer → repository → Postgres → response.

**Must not:**
- Use mocks for the external services being tested. Mocking Postgres inside an integration test defeats the purpose.
- Assert on internal implementation details of SQLAlchemy (e.g., query plans). Assert on observable behavior only.

---

### Contract (`tests/contract/`)

**Purpose:** Assert that every endpoint in Appendix A of the spec exists, behaves correctly, and conforms to the protocol obligations. These tests are the machine-readable form of the spec. They must stay green throughout all development phases; a red contract test is a regression against the spec, not just a test failure.

**Location:** `tests/contract/`.

**Mark:** `@pytest.mark.contract`. Contract tests run in CI on every push.

**Transport:** `httpx.AsyncClient` with `app=app` (ASGI transport — no real network socket required). The app under test uses a real Postgres and a real kubo node (same testcontainers setup as integration tests). This is intentional: contract tests must catch integration-level failures, not just schema failures.

**Coverage:** every URI from Appendix A must have at least one contract test. The full list:

```
/users/{username}
/users/{username}/inbox
/users/{username}/outbox
/users/{username}/followers
/users/{username}/following
/users/{username}/pinned
/users/{username}/built
/users/{username}/{model-slug}
/users/{username}/{model-slug}/v/{n}
/users/{username}/{model-slug}/versions
/activities/{id}
/objects/{id}
/collections/{username}/{collection-slug}
/.well-known/webfinger
/.well-known/nodeinfo
/.well-known/host-meta
/ipfs/{cid}
```

**Each endpoint test must assert:**
- The endpoint exists (no 404 for valid inputs).
- Correct status code for the happy path (200, 201, or 202 as appropriate).
- Content negotiation: `Accept: application/activity+json` returns AP JSON-LD with `Content-Type: application/activity+json`. `Accept: application/json` returns plain JSON. `Accept: text/html` returns 200 or 406 depending on the endpoint — document the expected behavior per endpoint. `Accept: application/xml` returns 406 for all AP endpoints.
- Response schema validates against the corresponding Pydantic schema generated from the spec.
- Error responses for invalid input match RFC 7807 Problem Details format: `Content-Type: application/problem+json`, JSON body with `type`, `title`, `status`, `detail` fields.
- Malformed or missing required input fields return 422 with a body that identifies which field failed.

**Must not:**
- Mock the database or kubo. See above.
- Depend on test execution order. Each contract test must be independently runnable.

---

## Inbox idempotency

Posting the same `Activity.id` to an inbox twice must produce exactly one effect. This is a protocol requirement: the receiving instance must deduplicate by `id` before processing.

This is tested by a dedicated contract test in `tests/contract/test_inbox.py`:

1. POST a valid `Create` activity with a unique `id` to `/users/{username}/inbox`.
2. Assert 202 response.
3. POST the identical activity (same `id`) again.
4. Assert 202 response (the server must not return an error — silently discarding a duplicate is correct).
5. Query the resulting state (e.g., object count, activity count) and assert it changed exactly once.

This test must not be skipped, mocked, or marked as expected-failure. It is a first-class regression test for a hard correctness requirement.

---

## Federation smoke tests (`tests/federation/`)

**Purpose:** Validate the two-instance demo end-to-end. Two app instances (`a.built.local` and `b.built.local`) with separate Postgres databases and separate kubo nodes run the 7-step demo programmatically:

1. Instance A creates a Person actor for user `alice`.
2. Instance B creates a Person actor for user `bob`.
3. `bob` on B follows `alice` on A.
4. `alice` publishes a Model. Delivery queue dispatches the `Create` activity to `bob`'s inbox on B.
5. Assert: `bob`'s outbox on B reflects the received `Create`.
6. `bob` pins the model. Assert: kubo on B has the CID pinned.
7. `bob` creates a Built activity on the model. Assert: `alice`'s inbox on A receives the `Built`; the model's build count increments on A.

**Mark:** `@pytest.mark.federation`. Federation tests are excluded from normal CI (`pytest -m "not federation and not integration"`). They run in a dedicated CI job (scheduled or manually triggered) or locally with:

```
pytest -m federation
```

**Infrastructure:** two independent testcontainers Postgres instances, two independent kubo containers, two FastAPI app instances wired together. HTTP between the two app instances goes through real sockets (loopback), not ASGI transport, to exercise the full HTTP Signatures path.

**Must not:** be run in the default test suite. They are too slow and require too many resources for per-push CI.

---

## Standard fixtures

All shared fixtures live in `tests/conftest.py`. Suite-specific overrides live in `tests/<suite>/conftest.py`.

**`db_session`** (function scope): Async SQLAlchemy session wrapping a rolled-back transaction. Integration and contract tests use this to get a clean DB state for each test without truncating tables.

```python
@pytest_asyncio.fixture
async def db_session(postgres_container) -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        async with session.begin():
            yield session
            await session.rollback()
```

**`kubo_node`** (session scope): testcontainers kubo container. Yields a `KuboClient` pointed at the container's HTTP API port. The container is started once per session and torn down after.

**`app`** (session scope): FastAPI application instance with `lifespan` executed, connected to the `postgres_container` and `kubo_node` fixtures via dependency overrides.

**`http_client`** (function scope): `httpx.AsyncClient` with `app=app` transport and `base_url="http://test"`. Every contract test receives this; do not construct clients inline in test functions.

```python
@pytest_asyncio.fixture
async def http_client(app) -> AsyncGenerator[httpx.AsyncClient, None]:
    async with httpx.AsyncClient(app=app, base_url="http://test") as client:
        yield client
```

**`alice`** (function scope): a pre-seeded `Person` actor with a generated RSA keypair, stored in the test database and accessible as a domain object. Used by contract and federation tests that need a real actor with signing capability. The fixture inserts the actor via the repository (not raw SQL) so that ORM mapping is exercised.

```python
@pytest_asyncio.fixture
async def alice(db_session) -> Person:
    keypair = generate_rsa_keypair()
    actor = Person(
        username="alice",
        domain="built.xqua.org",
        public_key_pem=keypair.public_pem,
        private_key_pem=keypair.private_pem,
    )
    repo = PersonRepository(db_session)
    return await repo.create(actor)
```

---

## Mastodon compatibility test

A dedicated contract test in `tests/contract/test_mastodon_compat.py` verifies that the Mastodon bridge obligation from the spec is upheld. It requires no Mastodon instance — it only validates that responses conform to what a Mastodon server would accept.

**Actor degradation test:**

```python
async def test_actor_degrades_to_ap_person(http_client, alice):
    response = await http_client.get(
        f"/users/{alice.username}",
        headers={"Accept": "application/activity+json"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["type"] == "Person"
    assert "inbox" in body
    assert "outbox" in body
    assert "followers" in body
    assert "following" in body
    assert "publicKey" in body
    # No Built-specific vocabulary required for the response to parse as AP Person
    # All fields above are standard ActivityStreams/Security vocab
```

**Model fallback test:**

```python
async def test_model_degrades_to_note(http_client, alice, seeded_model):
    response = await http_client.get(
        f"/users/{alice.username}/{seeded_model.slug}",
        headers={"Accept": "application/activity+json"},
    )
    assert response.status_code == 200
    body = response.json()
    # Must include Note in the type array (fallback for non-Built consumers)
    assert "Note" in body["type"]
    # Must include content field (HTML summary) readable without Built vocab
    assert body.get("content")
    # Must include at least one attachment with an HTTPS URL (not ipfs://)
    attachments = body.get("attachment", [])
    assert any(
        a.get("url", "").startswith("https://") for a in attachments
    ), "Model must have at least one attachment with an HTTPS-accessible URL"
    # attributedTo must be present and parseable as an actor URI
    assert body.get("attributedTo")
```

The test asserts that a client with no knowledge of `https://built.xqua.org/ns/v1` can still parse the response as a valid `Note` with `attachment` and `content` fields. Built-specific fields (`format`, `mainFile`, `parameters`) may be present but must not be required for the response to be useful to a standard ActivityStreams consumer.

These tests run in the contract suite (`@pytest.mark.contract`) and are included in the default CI run.
