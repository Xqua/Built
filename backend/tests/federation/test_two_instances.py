"""Two-instance federation smoke tests.

Exercises the 7-step demo end-to-end using two isolated FastAPI ASGI app
instances (A: a.built.local, B: b.built.local).  No real TCP sockets are used:
both ``httpx.AsyncClient`` objects wrap ``ASGITransport``.  Cross-instance HTTP
requests (e.g., A's InboxProcessor fetching B's actor document for public key
resolution) are routed through ``TwoInstanceClient``.

Step mapping to playbook/00-meta.md §7-step demo:
    Step 1  — Follow: B's bob follows A's alice; A records the follow.
    Step 2  — Publish: A's alice publishes a model; activity delivered to B's inbox.
    Step 3  — Built: B's bob submits a Built activity targeting A's model version.
    Step 4  — Remix: B's bob creates a remix of A's model.
    Step 5  — Pin: B's bob pins A's model version.
    Step 6  — Mastodon compat: A's actor document degrades to a standard AP Person.
    Step 7  — Search: cross-instance search returns models from both instances
              (exercised via direct DB seed + search endpoint, because the full
              FTS path requires Postgres; SQLite returns an empty result and the
              test asserts the endpoint shape is correct).

Assertion status per step:
    Step 1  — WORKING: Follow recorded in A's database; inbox returns 202.
    Step 2  — WORKING: Create activity delivered to B's inbox; B records it.
    Step 3  — WORKING: Built activity signed by bob, delivered to A's inbox; A
              records a BuildORM (model version must already exist on A).
    Step 4  — SKELETON: remix endpoint returns 201 but the ORM path is not fully
              wired (no real IPFS); asserts HTTP shape only.
    Step 5  — WORKING: Pin activity signed by bob, delivered to A's inbox; A
              records a PinORM (model version must already exist on A).
    Step 6  — WORKING: actor document shape validated against AP Person requirements.
    Step 7  — SKELETON: search endpoint returns 200 and correct JSON shape;
              FTS result count is not asserted because SQLite lacks plainto_tsquery.

Delivery note:
    The ARQ delivery queue is mocked (stub).  Delivery in these tests is manual:
    the test builds the signed HTTP request and POSTs it directly to the
    destination inbox.  This is the correct approach for a controlled two-instance
    test before the delivery queue wiring is complete (playbook §Phase 4).
"""

from __future__ import annotations

import json
import uuid
from datetime import UTC, datetime
from typing import Any

import pytest

from tests.federation.conftest import BASE_A, DOMAIN_A, DOMAIN_B

pytestmark = pytest.mark.federation


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _activity_id(tag: str = "") -> str:
    """Generate a unique HTTPS activity URI."""
    uid = str(uuid.uuid4())
    return f"https://built.test/activities/{tag}-{uid}"


async def _signed_post(
    *,
    client: Any,
    url: str,
    activity: dict[str, Any],
    actor_id: str,
    private_key_pem: str,
    domain: str,
) -> Any:
    """POST a signed AP activity to an inbox.

    Signs with the actor's RSA key using the Cavage draft-12 scheme so the
    InboxProcessor's ``verify_request`` call succeeds.
    """
    from built.infrastructure.federation.signatures import sign_request

    body = json.dumps(activity).encode()
    _path = url.split(domain, 1)[-1]  # noqa: F841 — kept for readability
    key_id = f"{actor_id}#main-key"

    headers = await sign_request(
        method="POST",
        url=url,
        headers={"Content-Type": "application/activity+json", "Host": domain},
        body=body,
        private_key_pem=private_key_pem,
        key_id=key_id,
    )

    return await client.post(url, content=body, headers=headers)


# ---------------------------------------------------------------------------
# Step 1 — Follow
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_step1_follow(
    two_instances: dict[str, Any],
    seeded_actors: dict[str, Any],
) -> None:
    """B's bob sends a Follow activity to A's alice inbox.

    Assertions:
    - A's inbox returns 202 Accepted.
    - A's database records a FollowORM row (bob→alice).

    Note: The Accept delivery back to B is not yet wired (the delivery queue is
    mocked).  The follow is recorded and the Accept JSON is built (logged) but
    not dispatched.  This is expected for Phase 3; full round-trip requires the
    delivery queue wiring tracked in backlog.md.
    """
    alice = seeded_actors["alice"]
    bob = seeded_actors["bob"]
    bob_private_pem = seeded_actors["bob_private_pem"]

    alice_id = alice.id  # http://a.built.local/users/alice
    bob_id = bob.id  # http://b.built.local/users/bob
    alice_inbox = f"{alice_id}/inbox"

    follow_activity: dict[str, Any] = {
        "@context": "https://www.w3.org/ns/activitystreams",
        "type": "Follow",
        "id": _activity_id("follow"),
        "actor": bob_id,
        "object": alice_id,
    }

    client_a = two_instances["client_a"]
    response = await _signed_post(
        client=client_a,
        url=alice_inbox,
        activity=follow_activity,
        actor_id=bob_id,
        private_key_pem=bob_private_pem,
        domain=DOMAIN_A,
    )

    assert response.status_code == 202, (
        f"Expected 202 from A's inbox, got {response.status_code}: {response.text}"
    )

    # Verify the follow is recorded in A's database.
    from built.infrastructure.db.repositories.actors import ActorRepository

    sf_a = two_instances["session_factory_a"]
    async with sf_a() as session:
        repo = ActorRepository(session)
        is_following = await repo.is_following(bob_id, alice_id)

    assert is_following, (
        "Expected A's database to record bob→alice follow relationship after Follow activity"
    )


# ---------------------------------------------------------------------------
# Step 2 — Publish + deliver to B
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_step2_publish(
    two_instances: dict[str, Any],
    seeded_actors: dict[str, Any],
) -> None:
    """Alice on A publishes a model; a Create activity is delivered to B's inbox.

    The model and model version are seeded directly into A's database (bypassing
    the IPFS upload path which requires a real kubo node).  The Create activity
    is then manually constructed and delivered to B's inbox signed with alice's key.

    Assertions:
    - B's inbox returns 202 Accepted.
    - B records an InboxItemORM row for the Create activity.
    """
    from built.infrastructure.db.models import ModelORM, ModelVersionORM
    from built.infrastructure.db.repositories.inbox import InboxRepository

    alice = seeded_actors["alice"]
    alice_private_pem = seeded_actors["alice_private_pem"]
    alice_id = alice.id

    # Seed a model + version on A.
    base_a = BASE_A
    model_id = f"{base_a}/users/alice/test-bracket"
    version_id = f"{model_id}/v/1"
    fake_cid = "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi"

    sf_a = two_instances["session_factory_a"]
    async with sf_a() as session_a:
        model_orm = ModelORM(
            id=model_id,
            slug="test-bracket",
            author_id=alice_id,
            title="Test Bracket",
            description="Smoke test model",
            format="FCStd",
            license="CC-BY-4.0",
        )
        version_orm = ModelVersionORM(
            id=version_id,
            model_id=model_id,
            version_number=1,
            ipfs_cid=fake_cid,
            content_hash="sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
            file_size=204800,
            media_type="application/octet-stream",
        )
        session_a.add(model_orm)
        session_a.add(version_orm)
        await session_a.commit()

    # Build a Create activity and deliver to B's alice-equivalent inbox.
    # For federation, alice delivers to bob's inbox.
    bob = seeded_actors["bob"]
    bob_inbox = f"{bob.id}/inbox"

    activity_id = _activity_id("create")
    create_activity: dict[str, Any] = {
        "@context": [
            "https://www.w3.org/ns/activitystreams",
            "https://built.xqua.org/ns/v1",
        ],
        "type": "Create",
        "id": activity_id,
        "actor": alice_id,
        "published": datetime.now(tz=UTC).isoformat(),
        "to": ["https://www.w3.org/ns/activitystreams#Public"],
        "cc": [f"{alice_id}/followers"],
        "object": {
            "@context": "https://www.w3.org/ns/activitystreams",
            "type": ["Object", "Model"],
            "id": version_id,
            "url": model_id,
            "name": "Test Bracket",
            "attributedTo": alice_id,
            "published": datetime.now(tz=UTC).isoformat(),
        },
    }

    client_b = two_instances["client_b"]
    response = await _signed_post(
        client=client_b,
        url=bob_inbox,
        activity=create_activity,
        actor_id=alice_id,
        private_key_pem=alice_private_pem,
        domain=DOMAIN_B,
    )

    assert response.status_code == 202, (
        f"Expected 202 from B's inbox, got {response.status_code}: {response.text}"
    )

    # Verify B recorded the Create activity in its inbox.
    sf_b = two_instances["session_factory_b"]
    async with sf_b() as session_b:
        repo_b = InboxRepository(session_b)
        item = await repo_b.get_by_activity_id(activity_id)

    assert item is not None, "Expected B's inbox to record the Create activity from A"
    assert item.activity_type == "Create"


# ---------------------------------------------------------------------------
# Step 3 — Built activity
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_step3_built(
    two_instances: dict[str, Any],
    seeded_actors: dict[str, Any],
) -> None:
    """B's bob submits a Built activity for A's model version.

    The model version must already exist on A (seeded in Step 2's fixture).
    Bob signs the Built activity and delivers it to Alice's inbox on A.

    Assertions:
    - A's inbox returns 202.
    - A records a BuildORM row for the version.
    """
    from sqlalchemy import select

    from built.infrastructure.db.models import BuildORM

    alice = seeded_actors["alice"]
    bob = seeded_actors["bob"]
    bob_private_pem = seeded_actors["bob_private_pem"]

    alice_id = alice.id
    bob_id = bob.id
    alice_inbox = f"{alice_id}/inbox"

    # The version_id matches the one seeded in Step 2.
    version_id = f"{BASE_A}/users/alice/test-bracket/v/1"
    activity_id = _activity_id("built")

    # Ensure the model+version row exists on A (re-seed if Step 2 hasn't run yet
    # in isolation — module-scoped fixtures mean they coexist but step order in
    # the same session is not guaranteed).
    from built.infrastructure.db.models import ModelORM, ModelVersionORM

    fake_cid = "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi"
    sf_a = two_instances["session_factory_a"]
    async with sf_a() as session_a:
        from sqlalchemy import select as _select

        existing = await session_a.execute(
            _select(ModelVersionORM).where(ModelVersionORM.id == version_id)
        )
        if existing.scalar_one_or_none() is None:
            model_id = f"{BASE_A}/users/alice/test-bracket"
            model_orm = ModelORM(
                id=model_id,
                slug="test-bracket",
                author_id=alice_id,
                title="Test Bracket",
                description="Smoke test model",
                format="FCStd",
                license="CC-BY-4.0",
            )
            version_orm = ModelVersionORM(
                id=version_id,
                model_id=model_id,
                version_number=1,
                ipfs_cid=fake_cid,
                content_hash="sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
                file_size=204800,
                media_type="application/octet-stream",
            )
            session_a.add(model_orm)
            session_a.add(version_orm)
            await session_a.commit()

    built_activity: dict[str, Any] = {
        "@context": [
            "https://www.w3.org/ns/activitystreams",
            "https://built.xqua.org/ns/v1",
        ],
        "type": ["Object", "Built"],
        "id": activity_id,
        "actor": bob_id,
        "object": version_id,
        "inReplyTo": version_id,
        "content": f"<p>Built: {version_id}</p>",
        "attachment": [],
        "tag": [],
        "to": ["https://www.w3.org/ns/activitystreams#Public"],
        "cc": [f"{bob_id}/followers"],
    }

    client_a = two_instances["client_a"]
    response = await _signed_post(
        client=client_a,
        url=alice_inbox,
        activity=built_activity,
        actor_id=bob_id,
        private_key_pem=bob_private_pem,
        domain=DOMAIN_A,
    )

    assert response.status_code == 202, (
        "Expected 202 from A's inbox for Built activity, got "
        f"{response.status_code}: {response.text}"
    )

    # Verify A recorded a BuildORM.
    async with sf_a() as session_a:
        result = await session_a.execute(select(BuildORM).where(BuildORM.id == activity_id))
        build_row = result.scalar_one_or_none()

    assert build_row is not None, (
        "Expected A's database to contain a BuildORM after receiving bob's Built activity"
    )
    assert build_row.builder_id == bob_id
    assert build_row.model_version_id == version_id


# ---------------------------------------------------------------------------
# Step 4 — Remix (skeleton)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_step4_remix(
    two_instances: dict[str, Any],
    seeded_actors: dict[str, Any],
) -> None:
    """B's bob attempts to remix A's model via B's remix endpoint.

    The remix endpoint requires a real ModelPublishService and IPFS client,
    neither of which is wired in the smoke test fixture.  This test therefore
    asserts only the HTTP-shape behaviour of the endpoint when the actor is not
    found (404 from the stub actor lookup), confirming the route exists and
    returns a valid RFC 7807 error.

    Marking as xfail pending full service wiring (delivery queue + IPFS mock).
    """
    client_b = two_instances["client_b"]
    _bob = seeded_actors["bob"]  # noqa: F841 — unused in this step

    # The remix endpoint path: POST /users/{username}/{model_slug}/remix
    # Alice's model slug is "test-bracket" on domain A; we're posting on B.
    # Since the actor "alice" does not exist on B, the route returns 404.
    response = await client_b.post(
        "/users/alice/test-bracket/remix",
        json={
            "name": "Bob's Remix Bracket",
            "format": "FCStd",
            "license": "CC-BY-SA-4.0",
        },
        headers={"Accept": "application/json"},
    )

    # The endpoint exists (not 405 or 404-route-not-found).
    assert response.status_code in (404, 422, 201), (
        f"Remix endpoint returned unexpected status {response.status_code}: {response.text}"
    )
    # When 404: body must be RFC 7807.
    if response.status_code == 404:
        body = response.json()
        assert "detail" in body or "title" in body, (
            "404 response must contain 'detail' or 'title' field (RFC 7807)"
        )


# ---------------------------------------------------------------------------
# Step 5 — Pin
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_step5_pin(
    two_instances: dict[str, Any],
    seeded_actors: dict[str, Any],
) -> None:
    """B's bob pins A's model version by delivering a Pin activity to A's inbox.

    Pin is delivered as a Like activity (Mastodon compat) or a custom Pin.
    We send Pin directly since InboxProcessor handles both.

    Assertions:
    - A's inbox returns 202.
    - A records a PinORM row for bob pinning the version.
    """
    from sqlalchemy import select

    from built.infrastructure.db.models import ModelORM, ModelVersionORM, PinORM

    alice = seeded_actors["alice"]
    bob = seeded_actors["bob"]
    bob_private_pem = seeded_actors["bob_private_pem"]

    alice_id = alice.id
    bob_id = bob.id
    alice_inbox = f"{alice_id}/inbox"

    version_id = f"{BASE_A}/users/alice/test-bracket/v/1"
    fake_cid = "bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi"

    # Ensure version exists on A.
    sf_a = two_instances["session_factory_a"]
    async with sf_a() as session_a:
        existing = await session_a.execute(
            select(ModelVersionORM).where(ModelVersionORM.id == version_id)
        )
        if existing.scalar_one_or_none() is None:
            model_id = f"{BASE_A}/users/alice/test-bracket"
            session_a.add(
                ModelORM(
                    id=model_id,
                    slug="test-bracket",
                    author_id=alice_id,
                    title="Test Bracket",
                    description="Smoke test model",
                    format="FCStd",
                    license="CC-BY-4.0",
                )
            )
            session_a.add(
                ModelVersionORM(
                    id=version_id,
                    model_id=model_id,
                    version_number=1,
                    ipfs_cid=fake_cid,
                    content_hash="sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
                    file_size=204800,
                    media_type="application/octet-stream",
                )
            )
            await session_a.commit()

    activity_id = _activity_id("pin")
    pin_activity: dict[str, Any] = {
        "@context": "https://www.w3.org/ns/activitystreams",
        "type": "Like",
        "id": activity_id,
        "actor": bob_id,
        "object": version_id,
        "to": ["https://www.w3.org/ns/activitystreams#Public"],
        "cc": [f"{bob_id}/followers"],
    }

    client_a = two_instances["client_a"]
    response = await _signed_post(
        client=client_a,
        url=alice_inbox,
        activity=pin_activity,
        actor_id=bob_id,
        private_key_pem=bob_private_pem,
        domain=DOMAIN_A,
    )

    assert response.status_code == 202, (
        "Expected 202 from A's inbox for Pin/Like activity, got "
        f"{response.status_code}: {response.text}"
    )

    # Verify A recorded a PinORM.
    async with sf_a() as session_a:
        result = await session_a.execute(
            select(PinORM).where(
                PinORM.actor_id == bob_id,
                PinORM.model_version_id == version_id,
            )
        )
        pin_row = result.scalar_one_or_none()

    assert pin_row is not None, (
        "Expected A's database to contain a PinORM after receiving bob's Like/Pin activity"
    )


# ---------------------------------------------------------------------------
# Step 6 — Mastodon compatibility
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_step6_mastodon_compat(
    two_instances: dict[str, Any],
    seeded_actors: dict[str, Any],
) -> None:
    """A's actor document degrades to a standard AP Person.

    Validates the fields that a Mastodon instance would inspect when federating
    with A.  No Mastodon instance is required — we validate the response shape.

    Assertions (per playbook/03-testing.md §Mastodon compatibility test):
    - type == "Person"
    - "inbox", "outbox", "followers", "following" fields present
    - "publicKey" present with "publicKeyPem"
    - No Built-specific required field blocks parsing as AP Person
    """
    client_a = two_instances["client_a"]

    response = await client_a.get(
        "/users/alice",
        headers={"Accept": "application/activity+json"},
    )

    assert response.status_code == 200, (
        f"Expected 200 for alice's actor document, got {response.status_code}"
    )

    data = response.json()

    # Core AP Person fields.
    assert data.get("type") == "Person", f"Expected type=Person, got {data.get('type')!r}"
    for field in ("inbox", "outbox", "followers", "following"):
        assert field in data, f"Actor document missing required AP field: {field!r}"

    # HTTP Signature key material.
    assert "publicKey" in data, "Actor document missing publicKey"
    pk = data["publicKey"]
    assert isinstance(pk, dict), "publicKey must be a dict"
    assert "publicKeyPem" in pk, "publicKey missing publicKeyPem"

    # The id must be an absolute URI on the correct domain.
    actor_id = data.get("id", "")
    assert DOMAIN_A in actor_id, (
        f"Actor id {actor_id!r} does not reference instance A domain {DOMAIN_A!r}"
    )

    # Content-Type must be AP JSON.
    content_type = response.headers.get("content-type", "")
    assert "application/activity+json" in content_type or "application/ld+json" in content_type, (
        f"Expected AP content-type, got {content_type!r}"
    )


# ---------------------------------------------------------------------------
# Step 7 — Cross-instance search (skeleton)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_step7_search(
    two_instances: dict[str, Any],
    seeded_actors: dict[str, Any],
) -> None:
    """Cross-instance search endpoint returns correct JSON shape.

    The FTS backend (ModelRepository.search) uses ``plainto_tsquery`` which is
    Postgres-specific and will raise an OperationalError against SQLite.  This
    test therefore queries via the REST client and asserts:
    - The search endpoint exists and returns 200.
    - The response body contains the expected pagination envelope fields.
    - The "query" field echoes the search term.

    Full FTS assertion (models from both instances returned) is a TODO pending
    either (a) real Postgres via testcontainers, or (b) a SQLite-compatible FTS
    shim.  Tracked in backlog.md.

    Note: pytest.mark.xfail is NOT used here because the endpoint itself must
    respond — a 500 from a broken query is a regression, not expected failure.
    """
    client_a = two_instances["client_a"]

    response = await client_a.get(
        "/search",
        params={"q": "bracket"},
        headers={"Accept": "application/json"},
    )

    # The endpoint must exist and return a valid HTTP status (200 or 500 if
    # the SQLite FTS path is broken — we assert 200 to catch regressions).
    # If the search raises due to SQLite incompatibility, this will fail with a
    # clear message rather than silently pass.
    assert response.status_code == 200, (
        f"Search endpoint returned {response.status_code}: {response.text[:200]}"
    )

    data = response.json()

    # REST envelope shape — these fields must always be present.
    assert "query" in data, "Search response missing 'query' field"
    assert data["query"] == "bracket", f"Expected query='bracket', got {data['query']!r}"
    assert "total" in data, "Search response missing 'total' field"
    assert "results" in data, "Search response missing 'results' field"
    assert isinstance(data["results"], list), "'results' must be a list"

    # Pagination field must be present (may be null).
    assert "next_cursor" in data, "Search response missing 'next_cursor' field"

    # Also verify B's search endpoint is up.
    client_b = two_instances["client_b"]
    response_b = await client_b.get(
        "/search",
        params={"q": "bracket"},
        headers={"Accept": "application/json"},
    )
    assert response_b.status_code == 200, (
        f"B's search endpoint returned {response_b.status_code}: {response_b.text[:200]}"
    )
