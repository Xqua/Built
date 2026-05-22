"""Contract tests for the search endpoint.

Covers:
  GET /search
"""

import pytest

pytestmark = pytest.mark.contract


# ---------------------------------------------------------------------------
# GET /search — REST representation
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_search_returns_200_with_rest_envelope(client):
    """GET /search?q=bracket returns 200 with query, results, total fields."""
    response = await client.get(
        "/search",
        params={"q": "bracket"},
        headers={"Accept": "application/json"},
    )
    assert response.status_code == 200
    body = response.json()
    assert "query" in body
    assert "results" in body
    assert isinstance(body["results"], list)
    assert "total" in body


@pytest.mark.asyncio
async def test_search_query_field_echoes_input(client):
    """The query field in the REST response echoes the q parameter."""
    response = await client.get(
        "/search",
        params={"q": "bracket"},
        headers={"Accept": "application/json"},
    )
    assert response.status_code == 200
    assert response.json()["query"] == "bracket"


# ---------------------------------------------------------------------------
# GET /search — AP representation
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_search_ap_accept_returns_ordered_collection(client):
    """AP Accept → 200, body has type == 'OrderedCollection'."""
    response = await client.get(
        "/search",
        params={"q": "bracket"},
        headers={"Accept": "application/activity+json"},
    )
    assert response.status_code == 200
    body = response.json()
    assert body["type"] == "OrderedCollection"


# ---------------------------------------------------------------------------
# GET /search — missing required param
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_search_without_q_returns_all_models(client):
    """Omitting q returns all models (browse mode) → 200."""
    response = await client.get("/search")
    assert response.status_code == 200


# ---------------------------------------------------------------------------
# GET /search — new filter params in OpenAPI spec (M5.2)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_search_openapi_has_has_builds_param(client):
    """The OpenAPI spec for GET /search includes a 'has_builds' query parameter."""
    response = await client.get("/openapi.json")
    assert response.status_code == 200
    spec = response.json()
    search_params = [
        p["name"]
        for p in spec["paths"]["/search"]["get"]["parameters"]
    ]
    assert "has_builds" in search_params


@pytest.mark.asyncio
async def test_search_openapi_has_has_remixes_param(client):
    """The OpenAPI spec for GET /search includes a 'has_remixes' query parameter."""
    response = await client.get("/openapi.json")
    assert response.status_code == 200
    spec = response.json()
    search_params = [
        p["name"]
        for p in spec["paths"]["/search"]["get"]["parameters"]
    ]
    assert "has_remixes" in search_params


@pytest.mark.asyncio
async def test_search_openapi_has_parametric_param(client):
    """The OpenAPI spec for GET /search includes a 'parametric' query parameter."""
    response = await client.get("/openapi.json")
    assert response.status_code == 200
    spec = response.json()
    search_params = [
        p["name"]
        for p in spec["paths"]["/search"]["get"]["parameters"]
    ]
    assert "parametric" in search_params


@pytest.mark.asyncio
async def test_search_has_builds_returns_200(client):
    """GET /search?has_builds=true returns 200."""
    response = await client.get(
        "/search",
        params={"has_builds": "true"},
        headers={"Accept": "application/json"},
    )
    assert response.status_code == 200
    body = response.json()
    assert "results" in body


@pytest.mark.asyncio
async def test_search_has_remixes_returns_200(client):
    """GET /search?has_remixes=true returns 200."""
    response = await client.get(
        "/search",
        params={"has_remixes": "true"},
        headers={"Accept": "application/json"},
    )
    assert response.status_code == 200
    body = response.json()
    assert "results" in body


@pytest.mark.asyncio
async def test_search_parametric_returns_200(client):
    """GET /search?parametric=true returns 200."""
    response = await client.get(
        "/search",
        params={"parametric": "true"},
        headers={"Accept": "application/json"},
    )
    assert response.status_code == 200
    body = response.json()
    assert "results" in body
