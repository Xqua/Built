"""Contract tests for well-known discovery endpoints.

Covers:
  GET /.well-known/webfinger
  GET /.well-known/nodeinfo
  GET /nodeinfo/2.1
  GET /.well-known/host-meta
"""

import pytest

pytestmark = pytest.mark.contract

# ---------------------------------------------------------------------------
# GET /.well-known/webfinger
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_webfinger_returns_200_with_jrd_content_type(client):
    """WebFinger lookup returns 200 and a JRD or JSON Content-Type."""
    response = await client.get(
        "/.well-known/webfinger",
        params={"resource": "acct:leo@built.test"},
    )
    assert response.status_code == 200
    ct = response.headers.get("content-type", "")
    assert "jrd+json" in ct or "json" in ct


@pytest.mark.asyncio
async def test_webfinger_body_has_subject_and_links(client):
    """WebFinger body contains subject starting with 'acct:' and a links array."""
    response = await client.get(
        "/.well-known/webfinger",
        params={"resource": "acct:leo@built.test"},
    )
    assert response.status_code == 200
    body = response.json()
    assert "subject" in body
    assert body["subject"].startswith("acct:")
    assert "links" in body
    assert isinstance(body["links"], list)
    assert len(body["links"]) >= 1


# ---------------------------------------------------------------------------
# GET /.well-known/nodeinfo
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_nodeinfo_discovery_returns_200_with_links(client):
    """NodeInfo discovery document returns 200 with a links array."""
    response = await client.get("/.well-known/nodeinfo")
    assert response.status_code == 200
    body = response.json()
    assert "links" in body
    assert isinstance(body["links"], list)
    assert len(body["links"]) >= 1


@pytest.mark.asyncio
async def test_nodeinfo_discovery_links_point_to_21(client):
    """NodeInfo discovery links array contains at least one link to nodeinfo 2.1."""
    response = await client.get("/.well-known/nodeinfo")
    assert response.status_code == 200
    body = response.json()
    rels = [link.get("rel", "") for link in body["links"]]
    assert any("2.1" in rel for rel in rels), (
        f"Expected at least one link with rel pointing to nodeinfo 2.1, got: {rels}"
    )


# ---------------------------------------------------------------------------
# GET /nodeinfo/2.1
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_nodeinfo_21_returns_200(client):
    """GET /nodeinfo/2.1 returns 200."""
    response = await client.get("/nodeinfo/2.1")
    assert response.status_code == 200


@pytest.mark.asyncio
async def test_nodeinfo_21_software_name_is_built(client):
    """NodeInfo 2.1 body has software.name == 'built'."""
    response = await client.get("/nodeinfo/2.1")
    assert response.status_code == 200
    body = response.json()
    assert body["software"]["name"] == "built"


@pytest.mark.asyncio
async def test_nodeinfo_21_protocols_includes_activitypub(client):
    """NodeInfo 2.1 protocols array includes 'activitypub'."""
    response = await client.get("/nodeinfo/2.1")
    assert response.status_code == 200
    body = response.json()
    assert "activitypub" in body["protocols"]


# ---------------------------------------------------------------------------
# GET /.well-known/host-meta
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_host_meta_returns_200_with_xml_content_type(client):
    """host-meta returns 200 and a Content-Type containing 'xml'."""
    response = await client.get("/.well-known/host-meta")
    assert response.status_code == 200
    ct = response.headers.get("content-type", "")
    assert "xml" in ct


# ---------------------------------------------------------------------------
# Webfinger error paths
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_webfinger_bad_resource_format_returns_400(client):
    """WebFinger with a malformed resource returns 400."""
    response = await client.get(
        "/.well-known/webfinger",
        params={"resource": "not-a-valid-acct-uri"},
    )
    assert response.status_code == 400


@pytest.mark.asyncio
async def test_webfinger_unknown_user_returns_404(client):
    """WebFinger for an unknown local user returns 404."""
    response = await client.get(
        "/.well-known/webfinger",
        params={"resource": "acct:nobody@built.test"},
    )
    assert response.status_code == 404


@pytest.mark.asyncio
async def test_webfinger_wrong_domain_returns_404(client):
    """WebFinger for a user on a different domain returns 404."""
    response = await client.get(
        "/.well-known/webfinger",
        params={"resource": "acct:leo@other.example"},
    )
    assert response.status_code == 404
