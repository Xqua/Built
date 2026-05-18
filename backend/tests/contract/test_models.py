"""Contract tests for model endpoints.

Covers:
  GET  /users/{username}/{model_slug}
  GET  /users/{username}/{model_slug}/v/{version}
  POST /users/{username}/models
  POST /users/{username}/{model_slug}/built
  POST /users/{username}/{model_slug}/pin
"""

import pytest

pytestmark = pytest.mark.contract

# ---------------------------------------------------------------------------
# GET /users/{username}/{model_slug} — Model at latest version
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_get_model_ap_accept_returns_model_type(client):
    """AP Accept → 200, type contains 'Model', has mainFile, license, format."""
    response = await client.get(
        "/users/leo/parametric-bracket",
        headers={"Accept": "application/activity+json"},
    )
    assert response.status_code == 200
    body = response.json()
    # ModelVersionAP uses type: list[str] = ["Object", "Model"]
    assert "Model" in body["type"]
    assert "mainFile" in body
    assert "license" in body
    assert "format" in body


@pytest.mark.asyncio
async def test_get_model_json_accept_returns_rest_shape(client):
    """application/json Accept → 200, flat REST shape with format, license, file_url."""
    response = await client.get(
        "/users/leo/parametric-bracket",
        headers={"Accept": "application/json"},
    )
    assert response.status_code == 200
    body = response.json()
    assert "format" in body
    assert "license" in body
    assert "file_url" in body


@pytest.mark.asyncio
async def test_get_model_html_accept_returns_406(client):
    """text/html Accept → 406 Not Acceptable."""
    response = await client.get(
        "/users/leo/parametric-bracket",
        headers={"Accept": "text/html"},
    )
    assert response.status_code == 406


# ---------------------------------------------------------------------------
# GET /users/{username}/{model_slug}/v/{version}
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_get_model_version_returns_matching_version(client):
    """Version endpoint returns the version number matching the path param."""
    response = await client.get(
        "/users/leo/parametric-bracket/v/3",
        headers={"Accept": "application/json"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["version"] == 3


@pytest.mark.asyncio
async def test_get_model_version_1_ap(client):
    """Version 1 via AP Accept returns a full AP object with matching version."""
    response = await client.get(
        "/users/leo/parametric-bracket/v/1",
        headers={"Accept": "application/activity+json"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["version"] == 1
    assert "Model" in body["type"]


# ---------------------------------------------------------------------------
# POST /users/{username}/models — Create model
# ---------------------------------------------------------------------------

_VALID_MODEL_BODY = {
    "name": "My Test Bracket",
    "description": "A bracket for testing purposes",
    "license": "CC-BY-4.0",
    "format": "FCStd",
    "tags": ["test", "bracket"],
}


@pytest.mark.asyncio
async def test_create_model_valid_body_returns_201(client):
    """Valid model creation body → 201 with id, format, license fields."""
    response = await client.post(
        "/users/leo/models",
        data={
            k: str(v) if not isinstance(v, list) else ",".join(v)
            for k, v in _VALID_MODEL_BODY.items()
        },
    )
    assert response.status_code == 201
    body = response.json()
    assert "id" in body
    assert "format" in body
    assert "license" in body


@pytest.mark.asyncio
async def test_create_model_missing_license_returns_422(client):
    """Omitting the required license field → 422 Unprocessable Entity."""
    body_no_license = {
        "name": "My Test Bracket",
        "description": "A bracket without a license",
        "format": "FCStd",
    }
    response = await client.post(
        "/users/leo/models",
        json=body_no_license,
    )
    assert response.status_code == 422


# ---------------------------------------------------------------------------
# POST /users/{username}/{model_slug}/built
# ---------------------------------------------------------------------------

_BUILT_ACTIVITY_BODY = {
    # @context must be a list — BuiltActivity inherits _ActivityBase whose
    # context field is typed as APContext = list[str].
    "@context": ["https://www.w3.org/ns/activitystreams"],
    "id": "https://built.test/activities/built-001",
    "actor": "https://built.test/users/leo",
    "object": "https://built.test/users/leo/parametric-bracket",
    "published": "2026-05-17T10:00:00Z",
    "to": ["https://www.w3.org/ns/activitystreams#Public"],
    "cc": [],
    "material": "PLA",
    "machine": "Prusa MK4",
    "notes": "Great print!",
}


@pytest.mark.asyncio
async def test_post_built_returns_202(client):
    """Submit a Built activity → 202 Accepted."""
    response = await client.post(
        "/users/leo/parametric-bracket/built",
        json=_BUILT_ACTIVITY_BODY,
    )
    assert response.status_code == 202


# ---------------------------------------------------------------------------
# POST /users/{username}/{model_slug}/pin
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_post_pin_returns_202(client):
    """Pin a model → 202 Accepted."""
    response = await client.post(
        "/users/leo/parametric-bracket/pin",
    )
    assert response.status_code == 202
