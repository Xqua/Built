"""Contract tests for error response shapes.

Verifies that error responses conform to RFC 7807 Problem Details format
(application/problem+json with status, title, detail fields).

See playbook/04-api-design.md §2.
"""

import pytest

pytestmark = pytest.mark.contract


# ---------------------------------------------------------------------------
# 404 — Unknown path
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_nonexistent_path_returns_404(client):
    """Requesting a path that does not exist returns 404."""
    response = await client.get("/nonexistent-path-that-does-not-exist")
    assert response.status_code == 404


# ---------------------------------------------------------------------------
# 422 — Validation errors are Problem Detail shaped
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_signup_empty_body_returns_422_problem_detail(client):
    """POST /auth/signup with empty body → 422, RFC 7807 Problem Detail body."""
    response = await client.post(
        "/auth/signup",
        json={},
    )
    assert response.status_code == 422
    body = response.json()
    # RFC 7807 Problem Details required fields.
    assert "status" in body, f"Missing 'status' in error body: {body}"
    assert "title" in body, f"Missing 'title' in error body: {body}"
    assert "detail" in body, f"Missing 'detail' in error body: {body}"
    assert body["status"] == 422


@pytest.mark.asyncio
async def test_signup_empty_body_problem_detail_content_type(client):
    """422 response has Content-Type: application/problem+json."""
    response = await client.post(
        "/auth/signup",
        json={},
    )
    assert response.status_code == 422
    ct = response.headers.get("content-type", "")
    assert "application/problem+json" in ct, (
        f"Expected application/problem+json Content-Type, got: {ct}"
    )


# ---------------------------------------------------------------------------
# 422 — Missing required query param
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_search_without_q_returns_422(client):
    """GET /search without q parameter → 422 with Problem Detail body."""
    response = await client.get("/search")
    assert response.status_code == 422
    body = response.json()
    assert "status" in body
    assert body["status"] == 422
