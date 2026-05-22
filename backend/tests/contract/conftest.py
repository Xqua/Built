"""Contract test fixtures.

Sets up a FastAPI ASGI test client backed by the real ``create_app()`` factory.
Uses dependency overrides with test doubles to avoid requiring a live database,
Redis, or kubo node. The doubles return plausible data for "leo@built.test" so
that contract tests verify the HTTP shape end-to-end.

When contract tests graduate to full integration tests the fixtures here will be
augmented with testcontainers setup (see playbook/03-testing.md §Standard fixtures).
"""

import os
from datetime import UTC, datetime
from unittest.mock import AsyncMock, MagicMock

import httpx
import pytest
import pytest_asyncio

# ---------------------------------------------------------------------------
# Env vars — must be set before Settings is instantiated (i.e. before the
# built package is imported). pytest collects conftest.py before test modules
# so this runs early enough.
# ---------------------------------------------------------------------------
os.environ.setdefault("INSTANCE_DOMAIN", "built.test")
os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://u:p@localhost/built")
os.environ.setdefault("REDIS_URL", "redis://localhost")
os.environ.setdefault("KUBO_API_URL", "http://localhost:5001")
os.environ.setdefault("KUBO_GATEWAY_URL", "http://localhost:8080")
os.environ.setdefault("SECRET_KEY", "test-secret-for-contract")
os.environ.setdefault("ADMIN_TOKEN", "contract-test-admin-token")
os.environ.setdefault("DEBUG", "true")  # enables http:// base_url


# ---------------------------------------------------------------------------
# Test doubles
# ---------------------------------------------------------------------------

_RSA_PUBLIC_KEY_PEM = (
    "-----BEGIN PUBLIC KEY-----\n"
    "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA2a2rwplBQLzHPZe5TNJH\n"
    "fake+contract+test+key+not+a+real+rsa+modulus==\n"
    "-----END PUBLIC KEY-----\n"
)


def _make_leo_orm_actor():  # type: ignore[no-untyped-def]
    """Return a fully-populated ActorORM for 'leo@built.test'."""
    from built.infrastructure.db.models import ActorORM

    actor_id = "http://built.test/users/leo"
    now = datetime(2026, 1, 15, 10, 0, 0, tzinfo=UTC)
    return ActorORM(
        id=actor_id,
        username="leo",
        domain="built.test",
        display_name="Leo Builder",
        bio="<p>Parametric model maker.</p>",
        inbox_url=f"{actor_id}/inbox",
        outbox_url=f"{actor_id}/outbox",
        followers_url=f"{actor_id}/followers",
        following_url=f"{actor_id}/following",
        public_key_pem=_RSA_PUBLIC_KEY_PEM,
        private_key_pem=None,
        is_local=True,
        password_hash=None,
        avatar_url=None,
        created_at=now,
        updated_at=now,
    )


def _make_fake_actor_repo():  # type: ignore[no-untyped-def]
    """Actor repository that returns Leo for local lookups, empty for everything else."""
    leo = _make_leo_orm_actor()
    repo = AsyncMock()
    leo_actor_id = "http://built.test/users/leo"

    async def _get_local(username: str):  # type: ignore[no-untyped-def]
        return leo if username == "leo" else None

    async def _get_by_id(actor_id: str):  # type: ignore[no-untyped-def]
        return leo if actor_id == leo_actor_id else None

    repo.get_local_by_username.side_effect = _get_local
    repo.get_by_id.side_effect = _get_by_id
    repo.get_followers.return_value = []
    repo.get_following.return_value = []
    return repo


def _make_fake_model_orm():  # type: ignore[no-untyped-def]
    """Return a plausible ModelORM for leo/parametric-bracket."""
    from built.infrastructure.db.models import ModelORM

    actor_id = "http://built.test/users/leo"
    model_id = f"{actor_id}/parametric-bracket"
    now = datetime(2026, 3, 1, 12, 0, 0, tzinfo=UTC)
    return ModelORM(
        id=model_id,
        slug="parametric-bracket",
        author_id=actor_id,
        title="Parametric Bracket",
        description="A fully parametric shelf bracket.",
        format="FCStd",
        license="CC-BY-4.0",
        is_parametric=True,
        status="published",
        created_at=now,
        deleted_at=None,
    )


def _make_fake_model_version_orm(version_number: int = 1):  # type: ignore[no-untyped-def]
    """Return a plausible ModelVersionORM for leo/parametric-bracket."""
    from built.infrastructure.db.models import ModelVersionORM

    actor_id = "http://built.test/users/leo"
    model_id = f"{actor_id}/parametric-bracket"
    version_id = f"{model_id}/v/{version_number}"
    now = datetime(2026, 3, 1, 12, 0, 0, tzinfo=UTC)
    return ModelVersionORM(
        id=version_id,
        model_id=model_id,
        version_number=version_number,
        ipfs_cid="bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi",
        content_hash="sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
        file_size=204800,
        media_type="application/octet-stream",
        thumbnail_cid="bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi",
        derived_from_url=None,
        changelog=None,
        published_at=now,
    )


def _make_fake_model_repo():  # type: ignore[no-untyped-def]
    """Model repository returning plausible data for leo/parametric-bracket."""
    actor_id = "http://built.test/users/leo"
    model_orm = _make_fake_model_orm()
    repo = AsyncMock()

    async def _get_by_author_slug(author_id: str, slug: str):  # type: ignore[no-untyped-def]
        if author_id == actor_id and slug == "parametric-bracket":
            return model_orm
        return None

    async def _get_latest_version(model_id: str):  # type: ignore[no-untyped-def]
        if model_id == model_orm.id:
            return _make_fake_model_version_orm(3)
        return None

    async def _get_version(model_id: str, version_number: int):  # type: ignore[no-untyped-def]
        if model_id == model_orm.id:
            return _make_fake_model_version_orm(version_number)
        return None

    async def _list_versions(model_id: str):  # type: ignore[no-untyped-def]
        if model_id == model_orm.id:
            return [_make_fake_model_version_orm(v) for v in range(3, 0, -1)]
        return []

    async def _create(model):  # type: ignore[no-untyped-def]
        return model

    async def _create_version(version):  # type: ignore[no-untyped-def]
        # Simulate the DB server_default for published_at.
        if version.published_at is None:
            version.published_at = datetime(2026, 5, 17, 0, 0, 0, tzinfo=UTC)
        return version

    async def _search(  # type: ignore[no-untyped-def]
        query: str | None,
        format: str | None,
        license: str | None,
        limit: int,
        cursor: str | None,
        has_builds: bool = False,
        has_remixes: bool = False,
        parametric: bool = False,
    ) -> tuple[list[object], int]:
        return [], 0

    async def _add_build(build):  # type: ignore[no-untyped-def]
        return build

    async def _add_pin(pin):  # type: ignore[no-untyped-def]
        return pin

    async def _get_build_by_id(build_id: str):  # type: ignore[no-untyped-def]
        """Return a fake BuildORM for any recognised object URI."""
        from built.infrastructure.db.models import BuildORM

        now = datetime(2026, 4, 10, 9, 30, 0, tzinfo=UTC)
        # Return a fake build for any object ID (contract test only needs shape).
        return BuildORM(
            id=build_id,
            builder_id=actor_id,
            model_version_id=f"{actor_id}/parametric-bracket/v/3",
            photo_cid=None,
            material="PLA",
            machine="Prusa MK4",
            notes="Test build for contract tests.",
            created_at=now,
        )

    repo.get_by_author_slug.side_effect = _get_by_author_slug
    repo.search.side_effect = _search
    repo.get_latest_version.side_effect = _get_latest_version
    repo.get_version.side_effect = _get_version
    repo.list_versions.side_effect = _list_versions
    repo.get_tags.return_value = ["freecad", "openhardware"]
    repo.get_build_count.return_value = 0
    repo.get_pin_count.return_value = 0
    repo.get_next_version_number.return_value = 4
    repo.create.side_effect = _create
    repo.create_version.side_effect = _create_version
    repo.add_tag = AsyncMock()
    repo.add_build.side_effect = _add_build
    repo.add_pin.side_effect = _add_pin
    repo.list_builds_by_actor.return_value = []
    repo.list_pins_by_actor.return_value = []
    repo.get_build_by_id.side_effect = _get_build_by_id
    repo.get_latest_version_ids_batch.return_value = {}
    repo.get_thumbnail_cids_batch.return_value = {}
    repo.get_counts_batch.return_value = {}
    repo.list_drafts_by_author.return_value = []
    repo.get_lineage_parent_with_details.return_value = None
    repo.get_lineage_children.return_value = []
    return repo


def _make_fake_inbox_repo():  # type: ignore[no-untyped-def]
    """Inbox repository stub — acts as if every activity is new."""
    repo = AsyncMock()
    repo.get_by_activity_id.return_value = None

    async def _create(item):  # type: ignore[no-untyped-def]
        return item

    repo.create.side_effect = _create
    repo.session = AsyncMock()
    return repo


def _make_fake_db_session():  # type: ignore[no-untyped-def]
    """Minimal AsyncSession stub that satisfies count queries and commit calls."""
    session = AsyncMock()
    session.commit = AsyncMock()
    result = MagicMock()
    result.scalar_one.return_value = 0
    session.execute.return_value = result
    return session


def _make_fake_feeds_repo():  # type: ignore[no-untyped-def]
    """FeedsRepository stub — returns empty lists for all feed queries."""
    repo = AsyncMock()
    repo.list_recent_builds.return_value = ([], None)
    repo.list_follow_suggestions.return_value = []
    repo.list_trending_tags.return_value = []
    repo.list_timeline.return_value = ([], None)
    return repo


def _make_fake_inbox_handler():  # type: ignore[no-untyped-def]
    """InboxHandlerService stub — accepts any well-formed activity without sig verification."""
    from built.application.federation.receive import InboxHandlerService

    handler = MagicMock(spec=InboxHandlerService)

    async def _handle(session, method, path, headers, body):  # type: ignore[no-untyped-def]
        import json

        try:
            data = json.loads(body)
        except Exception:
            return (422, "malformed")
        activity_id = data.get("id")
        if not activity_id:
            return (422, "activity must have an 'id' field")
        if not activity_id.startswith("https://"):
            return (422, "activity 'id' must be an absolute HTTPS URI")
        return (202, "accepted")

    handler.handle_inbox_post.side_effect = _handle
    return handler


@pytest.fixture(scope="module")
def app():  # type: ignore[no-untyped-def]
    """FastAPI application instance with dependency overrides for contract testing."""
    from built.interface.api.app import create_app
    from built.interface.dependencies.actors import get_http_client
    from built.interface.dependencies.auth import get_current_actor_id
    from built.interface.dependencies.db import (
        get_actor_repository,
        get_db,
        get_feeds_repository,
        get_inbox_repository,
        get_model_repository,
    )
    from built.interface.dependencies.federation import get_inbox_handler_service

    application = create_app()

    async def _fake_get_db():  # type: ignore[return]
        yield _make_fake_db_session()

    async def _fake_get_actor_repo():  # type: ignore[return]
        yield _make_fake_actor_repo()

    async def _fake_get_model_repo():  # type: ignore[return]
        yield _make_fake_model_repo()

    async def _fake_get_inbox_repo():  # type: ignore[return]
        yield _make_fake_inbox_repo()

    async def _fake_get_feeds_repo():  # type: ignore[return]
        yield _make_fake_feeds_repo()

    def _fake_get_http_client() -> httpx.AsyncClient:
        return httpx.AsyncClient()

    def _fake_get_inbox_handler():  # type: ignore[return]
        return _make_fake_inbox_handler()

    async def _fake_get_current_actor_id() -> str:
        return "http://built.test/users/leo"

    application.dependency_overrides[get_db] = _fake_get_db
    application.dependency_overrides[get_actor_repository] = _fake_get_actor_repo
    application.dependency_overrides[get_model_repository] = _fake_get_model_repo
    application.dependency_overrides[get_inbox_repository] = _fake_get_inbox_repo
    application.dependency_overrides[get_feeds_repository] = _fake_get_feeds_repo
    application.dependency_overrides[get_http_client] = _fake_get_http_client
    application.dependency_overrides[get_inbox_handler_service] = _fake_get_inbox_handler
    application.dependency_overrides[get_current_actor_id] = _fake_get_current_actor_id

    # app.state values required by delivery queue, kubo, and other dependencies.
    application.state.http_client = httpx.AsyncClient()
    application.state.delivery_queue = AsyncMock()
    kubo = MagicMock()
    kubo.ipfs_uri.side_effect = lambda cid: f"ipfs://{cid}"
    kubo.gateway_url_for.side_effect = lambda cid: f"http://localhost:8080/ipfs/{cid}"
    kubo.add = AsyncMock(return_value="bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi")
    kubo.pin_add = AsyncMock()
    application.state.kubo_client = kubo

    return application


@pytest_asyncio.fixture(scope="module")
async def client(app):  # type: ignore[no-untyped-def]
    """Async HTTP client using ASGI transport — no real socket required."""
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(
        transport=transport,
        base_url="http://built.test",
    ) as ac:
        yield ac
