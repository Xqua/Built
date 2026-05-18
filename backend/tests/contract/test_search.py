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
async def test_search_missing_q_param_returns_422(client):
    """Omitting the required q parameter → 422 Unprocessable Entity."""
    response = await client.get("/search")
    assert response.status_code == 422
