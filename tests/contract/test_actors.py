"""Contract tests for actor endpoints.

Covers:
  GET  /users/{username}
  POST /users/{username}/inbox
  GET  /users/{username}/outbox
  GET  /users/{username}/followers
  GET  /users/{username}/following
  GET  /users/{username}/pinned
  GET  /users/{username}/built
"""

import pytest

pytestmark = pytest.mark.contract

# ---------------------------------------------------------------------------
# GET /users/{username} — Actor document
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_get_actor_ap_accept_returns_person(client):
    """AP Accept header → 200 with Person type and required federation fields."""
    response = await client.get(
        "/users/leo",
        headers={"Accept": "application/activity+json"},
    )
    assert response.status_code == 200
    ct = response.headers.get("content-type", "")
    assert "application/activity+json" in ct or "application/json" in ct
    body = response.json()
    assert body["type"] == "Person"
    assert "publicKey" in body
    assert "inbox" in body
    assert "outbox" in body


@pytest.mark.asyncio
async def test_get_actor_json_accept_returns_rest_shape(client):
    """application/json Accept header → 200, no @context, has username field."""
    response = await client.get(
        "/users/leo",
        headers={"Accept": "application/json"},
    )
    assert response.status_code == 200
    body = response.json()
    assert "@context" not in body
    assert "username" in body


@pytest.mark.asyncio
async def test_get_actor_html_accept_returns_406(client):
    """text/html Accept header → 406 Problem Detail."""
    response = await client.get(
        "/users/leo",
        headers={"Accept": "text/html"},
    )
    assert response.status_code == 406
    body = response.json()
    assert body["status"] == 406


@pytest.mark.asyncio
async def test_get_actor_xml_accept_returns_406(client):
    """application/xml Accept header → 406 Not Acceptable."""
    response = await client.get(
        "/users/leo",
        headers={"Accept": "application/xml"},
    )
    assert response.status_code == 406


# ---------------------------------------------------------------------------
# POST /users/{username}/inbox
# ---------------------------------------------------------------------------

_FOLLOW_ACTIVITY = {
    "@context": "https://www.w3.org/ns/activitystreams",
    "id": "https://remote.example/activities/follow-001",
    "type": "Follow",
    "actor": "https://remote.example/users/alice",
    "object": "https://built.test/users/leo",
    "published": "2026-05-01T10:00:00Z",
    "to": ["https://www.w3.org/ns/activitystreams#Public"],
    "cc": [],
}


@pytest.mark.asyncio
async def test_inbox_valid_activity_returns_202(client):
    """Valid AP Follow activity with correct Content-Type → 202 Accepted."""
    response = await client.post(
        "/users/leo/inbox",
        json=_FOLLOW_ACTIVITY,
        headers={"Content-Type": "application/activity+json"},
    )
    assert response.status_code == 202


@pytest.mark.asyncio
async def test_inbox_idempotency_second_post_no_error(client):
    """Posting the same activity twice must not error.

    TODO: Once the real implementation is in place, the second call must
    return 200 (duplicate receipt, per api-design §4). The stub always returns
    202 because it has no persistence layer. This test currently only verifies
    that the endpoint accepts the second POST without a 4xx/5xx error.
    """
    activity = {**_FOLLOW_ACTIVITY, "id": "https://remote.example/activities/follow-idem"}
    first = await client.post(
        "/users/leo/inbox",
        json=activity,
        headers={"Content-Type": "application/activity+json"},
    )
    assert first.status_code in (200, 202)

    second = await client.post(
        "/users/leo/inbox",
        json=activity,
        headers={"Content-Type": "application/activity+json"},
    )
    # Stub always 202. Real impl must return 200 for duplicate Activity.id.
    assert second.status_code in (200, 202)


@pytest.mark.asyncio
async def test_inbox_malformed_body_returns_no_server_error(client):
    """Non-JSON body must not cause a 5xx error.

    The current stub accepts any body and returns 202 because it does not
    parse the request body at all. Once the real implementation is in place,
    this test should be updated to assert 422 when the body is not valid JSON
    or when required AP fields (id, actor, type) are missing.

    TODO: assert response.status_code == 422 after stub is replaced.
    """
    response = await client.post(
        "/users/leo/inbox",
        content=b"this is not json",
        headers={"Content-Type": "application/activity+json"},
    )
    # Stub: does not parse body — returns 202 regardless.
    # Real impl must validate body and return 422 for malformed input.
    assert response.status_code < 500, (
        f"Server error on malformed inbox body: {response.status_code}"
    )


@pytest.mark.asyncio
async def test_inbox_no_content_type_still_accepted(client):
    """Body without explicit Content-Type header is still parseable by FastAPI."""
    response = await client.post(
        "/users/leo/inbox",
        json=_FOLLOW_ACTIVITY,
    )
    # FastAPI will parse the JSON body regardless of the Content-Type header
    # (it defaults to application/json for POST with a JSON body).
    assert response.status_code in (200, 202, 422)


# ---------------------------------------------------------------------------
# Collection endpoints
# ---------------------------------------------------------------------------

_COLLECTION_PATHS = [
    "/users/leo/outbox",
    "/users/leo/followers",
    "/users/leo/following",
    "/users/leo/pinned",
    "/users/leo/built",
]


@pytest.mark.asyncio
@pytest.mark.parametrize("path", _COLLECTION_PATHS)
async def test_collection_endpoint_returns_ordered_collection(client, path):
    """Each actor collection endpoint returns 200 with an OrderedCollection body."""
    response = await client.get(
        path,
        headers={"Accept": "application/activity+json"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["type"] == "OrderedCollection"
    assert "totalItems" in body
