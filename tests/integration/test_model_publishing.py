"""Integration tests — model publishing against real Postgres and real kubo.

Tests cover:
- Uploading content to kubo and verifying CID format
- Pinning and confirming a file is pinned on the node
- Fetching content back via ``cat`` (content round-trip)
- Unpinning a CID
- Creating a model row + version row in Postgres and retrieving them
- Full-text search finding a model by title keyword
- ``pin_ls`` returns False for an unknown CID (failure path)
"""

import hashlib
import uuid

import pytest

from built.infrastructure.db.models import ActorORM, ModelORM, ModelVersionORM
from built.infrastructure.db.repositories.actors import ActorRepository
from built.infrastructure.db.repositories.models import ModelRepository
from built.infrastructure.federation.signatures import generate_rsa_keypair
from built.infrastructure.ipfs.client import KuboClient


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _make_actor(username: str) -> ActorORM:
    base = f"http://built.test/users/{username}"
    _, public_pem = generate_rsa_keypair()
    return ActorORM(
        id=base,
        username=username,
        domain="built.test",
        display_name=username.capitalize(),
        bio=None,
        inbox_url=f"{base}/inbox",
        outbox_url=f"{base}/outbox",
        followers_url=f"{base}/followers",
        following_url=f"{base}/following",
        public_key_pem=public_pem,
        private_key_pem=None,
        is_local=True,
        password_hash=None,
        avatar_url=None,
    )


def _sha256(data: bytes) -> str:
    return "sha256:" + hashlib.sha256(data).hexdigest()


# ---------------------------------------------------------------------------
# kubo (IPFS) tests
# ---------------------------------------------------------------------------


@pytest.mark.integration
async def test_kubo_add_returns_valid_cid(settings_obj, http_client):
    """Uploading content to the kubo node returns a valid CID string."""
    kubo = KuboClient(settings_obj.kubo_api_url, settings_obj.kubo_gateway_url, http_client)
    content = b"Hello, Built integration test! " + uuid.uuid4().bytes
    cid = await kubo.add(content, "hello.txt")

    # kubo returns either CIDv0 (Qm...) or CIDv1 (bafy...) depending on settings.
    assert cid.startswith("Qm") or cid.startswith("bafy"), (
        f"Unexpected CID format: {cid!r}"
    )


@pytest.mark.integration
async def test_kubo_add_and_pin_ls(settings_obj, http_client):
    """Content uploaded via ``add`` is automatically pinned on the local node."""
    kubo = KuboClient(settings_obj.kubo_api_url, settings_obj.kubo_gateway_url, http_client)
    content = b"pinned content " + uuid.uuid4().bytes
    cid = await kubo.add(content, "pinned.bin")

    # ``add`` pins by default; confirm via pin/ls.
    is_pinned = await kubo.pin_ls(cid)
    assert is_pinned is True


@pytest.mark.integration
async def test_kubo_cat_roundtrip(settings_obj, http_client):
    """Content stored via ``add`` can be retrieved verbatim via ``cat``."""
    kubo = KuboClient(settings_obj.kubo_api_url, settings_obj.kubo_gateway_url, http_client)
    original = b"FreeCAD model stub " + uuid.uuid4().bytes
    cid = await kubo.add(original, "model.fcstd")

    retrieved = await kubo.cat(cid)
    assert retrieved == original


@pytest.mark.integration
async def test_kubo_pin_add_and_rm(settings_obj, http_client):
    """pin_add pins a CID; pin_rm unpins it; pin_ls reflects the change."""
    kubo = KuboClient(settings_obj.kubo_api_url, settings_obj.kubo_gateway_url, http_client)
    content = b"unpin me " + uuid.uuid4().bytes
    cid = await kubo.add(content, "unpin.bin")

    # Add pin explicitly (already pinned by add, but calling again is idempotent).
    await kubo.pin_add(cid)
    assert await kubo.pin_ls(cid) is True

    # Remove the pin.
    await kubo.pin_rm(cid)
    assert await kubo.pin_ls(cid) is False


@pytest.mark.integration
async def test_kubo_pin_rm_unknown_cid_is_silent(settings_obj, http_client):
    """pin_rm on an unknown CID does not raise — kubo returns 'not pinned' silently."""
    kubo = KuboClient(settings_obj.kubo_api_url, settings_obj.kubo_gateway_url, http_client)
    # A CID that has never been pinned on this node.
    fake_cid = "QmZ4tDuvesekSs4qM5ZBKpXiZGun7S2CYtEZRB3DYXkjGx"
    # Should not raise.
    await kubo.pin_rm(fake_cid)


@pytest.mark.integration
async def test_kubo_pin_ls_unknown_cid_returns_false(settings_obj, http_client):
    """pin_ls returns False for a CID that is not pinned (failure path)."""
    kubo = KuboClient(settings_obj.kubo_api_url, settings_obj.kubo_gateway_url, http_client)
    fake_cid = "QmZ4tDuvesekSs4qM5ZBKpXiZGun7S2CYtEZRB3DYXkjGx"
    assert await kubo.pin_ls(fake_cid) is False


@pytest.mark.integration
async def test_kubo_gateway_url_for(settings_obj, http_client):
    """gateway_url_for returns a well-formed HTTPS-style gateway URL."""
    kubo = KuboClient(settings_obj.kubo_api_url, settings_obj.kubo_gateway_url, http_client)
    cid = "QmZ4tDuvesekSs4qM5ZBKpXiZGun7S2CYtEZRB3DYXkjGx"
    url = kubo.gateway_url_for(cid)
    assert url.endswith(f"/ipfs/{cid}")
    assert url.startswith("http")


# ---------------------------------------------------------------------------
# Postgres — model + model_version round-trip
# ---------------------------------------------------------------------------


@pytest.mark.integration
async def test_model_version_roundtrip(db_session, settings_obj, http_client):
    """Create a model + version, upload file to kubo, persist CID to Postgres, retrieve."""
    kubo = KuboClient(settings_obj.kubo_api_url, settings_obj.kubo_gateway_url, http_client)

    # Insert an author actor first (FK constraint).
    actor_repo = ActorRepository(db_session)
    actor = await actor_repo.create(_make_actor("publisher"))

    # Upload content to kubo.
    file_content = b"parametric widget v1 " + uuid.uuid4().bytes
    cid = await kubo.add(file_content, "widget.fcstd")

    model_id = f"http://built.test/users/publisher/widget-{uuid.uuid4().hex[:8]}"
    slug = f"widget-{uuid.uuid4().hex[:8]}"

    model_repo = ModelRepository(db_session)
    model = await model_repo.create(
        ModelORM(
            id=model_id,
            slug=slug,
            author_id=actor.id,
            title="Parametric Widget",
            description="A test widget for integration testing.",
            format="FCStd",
            license="MIT",
        )
    )
    assert model.id == model_id

    version_id = f"{model_id}/v/1"
    version = await model_repo.create_version(
        ModelVersionORM(
            id=version_id,
            model_id=model.id,
            version_number=1,
            ipfs_cid=cid,
            content_hash=_sha256(file_content),
            file_size=len(file_content),
            media_type="application/octet-stream",
        )
    )
    assert version.ipfs_cid == cid

    # Retrieve via repository.
    fetched_model = await model_repo.get_by_id(model_id)
    assert fetched_model is not None
    assert fetched_model.title == "Parametric Widget"

    fetched_version = await model_repo.get_version(model_id, 1)
    assert fetched_version is not None
    assert fetched_version.ipfs_cid == cid
    assert fetched_version.content_hash == _sha256(file_content)


@pytest.mark.integration
async def test_get_next_version_number(db_session, settings_obj, http_client):
    """get_next_version_number returns 1 for a new model and increments correctly."""
    kubo = KuboClient(settings_obj.kubo_api_url, settings_obj.kubo_gateway_url, http_client)

    actor_repo = ActorRepository(db_session)
    actor = await actor_repo.create(_make_actor("versioner"))

    slug = f"versioned-model-{uuid.uuid4().hex[:8]}"
    model_id = f"http://built.test/users/versioner/{slug}"

    model_repo = ModelRepository(db_session)
    model = await model_repo.create(
        ModelORM(
            id=model_id,
            slug=slug,
            author_id=actor.id,
            title="Versioned Model",
            description="",
            format="OpenSCAD",
            license="Apache-2.0",
        )
    )

    assert await model_repo.get_next_version_number(model.id) == 1

    content = b"v1 content " + uuid.uuid4().bytes
    cid = await kubo.add(content, "v1.scad")
    await model_repo.create_version(
        ModelVersionORM(
            id=f"{model_id}/v/1",
            model_id=model.id,
            version_number=1,
            ipfs_cid=cid,
            content_hash=_sha256(content),
            file_size=len(content),
            media_type="application/octet-stream",
        )
    )
    assert await model_repo.get_next_version_number(model.id) == 2


@pytest.mark.integration
async def test_search_finds_published_model(db_session, settings_obj):
    """Full-text search over title + description finds a model by keyword."""
    actor_repo = ActorRepository(db_session)
    # Use a unique username so rows don't collide with other tests in this session.
    unique_tag = uuid.uuid4().hex[:8]
    actor = await actor_repo.create(_make_actor(f"searcher-{unique_tag}"))

    unique_word = f"zyxwvutsrqp{unique_tag}"
    slug = f"searchable-{unique_tag}"
    model_id = f"http://built.test/users/searcher-{unique_tag}/{slug}"

    model_repo = ModelRepository(db_session)
    await model_repo.create(
        ModelORM(
            id=model_id,
            slug=slug,
            author_id=actor.id,
            title=f"Unique Widget {unique_word}",
            description="A model for FTS integration testing.",
            format="FCStd",
            license="MIT",
        )
    )

    # Flush so the FTS index is populated for this transaction.
    await db_session.flush()

    results, total = await model_repo.search(
        query=unique_word,
        format=None,
        license=None,
        limit=10,
        cursor=None,
    )
    assert total >= 1
    assert any(r.id == model_id for r in results)


@pytest.mark.integration
async def test_search_returns_empty_for_nonexistent_keyword(db_session, settings_obj):
    """Full-text search returns zero results for a keyword that matches nothing."""
    model_repo = ModelRepository(db_session)
    results, total = await model_repo.search(
        query="xyzzy_no_such_model_keyword_9999",
        format=None,
        license=None,
        limit=10,
        cursor=None,
    )
    assert total == 0
    assert results == []


@pytest.mark.integration
async def test_duplicate_model_slug_raises_integrity_error(db_session, settings_obj):
    """Two models with the same author + slug violate the unique constraint."""
    from sqlalchemy.exc import IntegrityError

    actor_repo = ActorRepository(db_session)
    actor = await actor_repo.create(_make_actor("dupauthor"))

    slug = "duplicate-slug"
    model_id_1 = "http://built.test/users/dupauthor/duplicate-slug"
    model_id_2 = "http://built.test/users/dupauthor/duplicate-slug-alt"

    model_repo = ModelRepository(db_session)
    await model_repo.create(
        ModelORM(
            id=model_id_1,
            slug=slug,
            author_id=actor.id,
            title="Model One",
            description="",
            format="FCStd",
            license="MIT",
        )
    )

    with pytest.raises(IntegrityError):
        await model_repo.create(
            ModelORM(
                id=model_id_2,
                slug=slug,  # same slug, same author → unique constraint violation
                author_id=actor.id,
                title="Model Two",
                description="",
                format="FCStd",
                license="MIT",
            )
        )
