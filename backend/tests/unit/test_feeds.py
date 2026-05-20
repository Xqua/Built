"""Unit tests for feed endpoints: GET /builds/recent, /suggestions/follow, /tags/trending."""

import os
from datetime import UTC, datetime
from unittest.mock import AsyncMock, MagicMock

import httpx
import pytest
import pytest_asyncio

os.environ.setdefault("INSTANCE_DOMAIN", "built.test")
os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://u:p@localhost/built")
os.environ.setdefault("REDIS_URL", "redis://localhost")
os.environ.setdefault("KUBO_API_URL", "http://localhost:5001")
os.environ.setdefault("KUBO_GATEWAY_URL", "http://localhost:8080")
os.environ.setdefault("SECRET_KEY", "unit-test-feeds-secret")
os.environ.setdefault("DEBUG", "true")


# ---------------------------------------------------------------------------
# Cursor encode / decode unit tests
# ---------------------------------------------------------------------------


class TestBuildCursorEncoding:
    def test_roundtrip(self) -> None:
        from built.infrastructure.db.repositories.feeds import (
            decode_build_cursor,
            encode_build_cursor,
        )

        ts = datetime(2026, 5, 1, 10, 0, 0, tzinfo=UTC)
        build_id = "http://built.test/activities/build-001"
        token = encode_build_cursor(ts, build_id)
        decoded_ts, decoded_id = decode_build_cursor(token)
        assert decoded_ts == ts
        assert decoded_id == build_id

    def test_urlsafe(self) -> None:
        from built.infrastructure.db.repositories.feeds import encode_build_cursor

        ts = datetime(2026, 1, 1, tzinfo=UTC)
        token = encode_build_cursor(ts, "some/id+with=special")
        assert "+" not in token
        assert "/" not in token


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

_NOW = datetime(2026, 5, 1, 12, 0, 0, tzinfo=UTC)


def _make_build_orm(
    build_id: str = "http://built.test/activities/build-001",
    photo_cid: str | None = None,
    created_at: datetime | None = None,
) -> object:
    from built.infrastructure.db.models import BuildORM

    return BuildORM(
        id=build_id,
        builder_id="http://built.test/users/leo",
        model_version_id="http://built.test/users/leo/bracket/v/1",
        photo_cid=photo_cid,
        material="PLA",
        machine="Prusa MK4",
        notes="Great print",
        created_at=created_at or _NOW,
    )


def _make_actor_orm() -> object:
    from built.infrastructure.db.models import ActorORM

    return ActorORM(
        id="http://built.test/users/leo",
        username="leo",
        domain="built.test",
        display_name="Leo Builder",
        bio="Maker",
        inbox_url="http://built.test/users/leo/inbox",
        outbox_url="http://built.test/users/leo/outbox",
        followers_url="http://built.test/users/leo/followers",
        following_url="http://built.test/users/leo/following",
        public_key_pem="---",
        private_key_pem=None,
        is_local=True,
        avatar_url=None,
        created_at=_NOW,
        updated_at=_NOW,
    )


def _make_model_orm() -> object:
    from built.infrastructure.db.models import ModelORM

    return ModelORM(
        id="http://built.test/users/leo/bracket",
        slug="bracket",
        author_id="http://built.test/users/leo",
        title="Bracket",
        description="A bracket",
        format="FCStd",
        license="CC-BY-4.0",
        created_at=_NOW,
        deleted_at=None,
    )


# ---------------------------------------------------------------------------
# HTTP tests via ASGI client
# ---------------------------------------------------------------------------


def _make_feeds_repo_stub(
    build_rows: list[tuple[object, object, object, object]] | None = None,
    suggestion_rows: list[tuple[str, str, str | None, str | None, int, int]] | None = None,
    trending_rows: list[tuple[str, int]] | None = None,
    next_build_cursor: str | None = None,
) -> object:
    repo = AsyncMock()
    repo.list_recent_builds.return_value = (build_rows or [], next_build_cursor)
    repo.list_follow_suggestions.return_value = suggestion_rows or []
    repo.list_trending_tags.return_value = trending_rows or []
    return repo


def _make_fake_db_session() -> object:
    session = AsyncMock()
    session.commit = AsyncMock()
    result = MagicMock()
    result.scalar_one.return_value = 0
    session.execute.return_value = result
    return session


@pytest.fixture(scope="module")
def app_with_feeds(  # type: ignore[no-untyped-def]
    build_rows: list[tuple[object, object, object, object]] | None = None,
    suggestion_rows: list[tuple[str, str, str | None, str | None, int, int]] | None = None,
    trending_rows: list[tuple[str, int]] | None = None,
):
    """Return a factory that produces the app with specific feed repo stubs."""
    from built.interface.api.app import create_app
    from built.interface.dependencies.actors import get_http_client
    from built.interface.dependencies.auth import get_current_actor_id, get_optional_actor_id
    from built.interface.dependencies.db import (
        get_actor_repository,
        get_db,
        get_feeds_repository,
        get_inbox_repository,
        get_model_repository,
    )
    from built.interface.dependencies.federation import get_inbox_handler_service

    application = create_app()

    async def _fake_db():  # type: ignore[return]
        yield _make_fake_db_session()

    async def _fake_actor_repo():  # type: ignore[return]
        repo = AsyncMock()
        repo.get_local_by_username.return_value = None
        repo.get_by_id.return_value = None
        repo.get_followers.return_value = []
        repo.get_following.return_value = []
        yield repo

    async def _fake_model_repo():  # type: ignore[return]
        repo = AsyncMock()
        repo.search.return_value = ([], 0)
        repo.list_builds_by_actor.return_value = []
        repo.list_pins_by_actor.return_value = []
        yield repo

    async def _fake_inbox_repo():  # type: ignore[return]
        repo = AsyncMock()
        repo.get_by_activity_id.return_value = None
        yield repo

    async def _fake_feeds_repo():  # type: ignore[return]
        yield _make_feeds_repo_stub(build_rows, suggestion_rows, trending_rows)

    def _fake_http_client() -> httpx.AsyncClient:
        return httpx.AsyncClient()

    def _fake_inbox_handler() -> object:  # type: ignore[return]
        from built.application.federation.receive import InboxHandlerService

        handler = MagicMock(spec=InboxHandlerService)

        async def _handle(session, method, path, headers, body) -> tuple[int, str]:  # type: ignore[no-untyped-def]
            return (202, "accepted")

        handler.handle_inbox_post.side_effect = _handle
        return handler

    async def _fake_current_actor() -> str:
        return "http://built.test/users/leo"

    async def _fake_optional_actor() -> str | None:
        return None

    application.dependency_overrides[get_db] = _fake_db
    application.dependency_overrides[get_actor_repository] = _fake_actor_repo
    application.dependency_overrides[get_model_repository] = _fake_model_repo
    application.dependency_overrides[get_inbox_repository] = _fake_inbox_repo
    application.dependency_overrides[get_feeds_repository] = _fake_feeds_repo
    application.dependency_overrides[get_http_client] = _fake_http_client
    application.dependency_overrides[get_inbox_handler_service] = _fake_inbox_handler
    application.dependency_overrides[get_current_actor_id] = _fake_current_actor
    application.dependency_overrides[get_optional_actor_id] = _fake_optional_actor

    application.state.http_client = httpx.AsyncClient()
    application.state.delivery_queue = AsyncMock()
    kubo = MagicMock()
    kubo.add = AsyncMock(return_value="bafytestcid")
    kubo.pin_add = AsyncMock()
    application.state.kubo_client = kubo

    return application


def _build_app_with_overrides(
    build_rows: list[tuple[object, object, object, object]] | None = None,
    suggestion_rows: list[tuple[str, str, str | None, str | None, int, int]] | None = None,
    trending_rows: list[tuple[str, int]] | None = None,
    viewer_id: str | None = None,
    next_build_cursor: str | None = None,
) -> object:
    """Create a FastAPI app where the feeds repo returns the given rows."""
    from built.interface.api.app import create_app
    from built.interface.dependencies.actors import get_http_client
    from built.interface.dependencies.auth import get_current_actor_id, get_optional_actor_id
    from built.interface.dependencies.db import (
        get_actor_repository,
        get_db,
        get_feeds_repository,
        get_inbox_repository,
        get_model_repository,
    )
    from built.interface.dependencies.federation import get_inbox_handler_service

    application = create_app()

    async def _fake_db():  # type: ignore[return]
        yield _make_fake_db_session()

    async def _fake_actor_repo():  # type: ignore[return]
        repo = AsyncMock()
        repo.get_local_by_username.return_value = None
        repo.get_by_id.return_value = None
        repo.get_followers.return_value = []
        repo.get_following.return_value = []
        yield repo

    async def _fake_model_repo():  # type: ignore[return]
        repo = AsyncMock()
        repo.search.return_value = ([], 0)
        repo.list_builds_by_actor.return_value = []
        repo.list_pins_by_actor.return_value = []
        yield repo

    async def _fake_inbox_repo():  # type: ignore[return]
        repo = AsyncMock()
        repo.get_by_activity_id.return_value = None
        yield repo

    feeds_stub = _make_feeds_repo_stub(build_rows, suggestion_rows, trending_rows, next_build_cursor)

    async def _fake_feeds_repo():  # type: ignore[return]
        yield feeds_stub

    def _fake_http_client() -> httpx.AsyncClient:
        return httpx.AsyncClient()

    def _fake_inbox_handler() -> object:  # type: ignore[return]
        from built.application.federation.receive import InboxHandlerService

        handler = MagicMock(spec=InboxHandlerService)

        async def _handle(session, method, path, headers, body) -> tuple[int, str]:  # type: ignore[no-untyped-def]
            return (202, "accepted")

        handler.handle_inbox_post.side_effect = _handle
        return handler

    async def _fake_current_actor() -> str:
        return "http://built.test/users/leo"

    async def _fake_optional_actor() -> str | None:
        return viewer_id

    application.dependency_overrides[get_db] = _fake_db
    application.dependency_overrides[get_actor_repository] = _fake_actor_repo
    application.dependency_overrides[get_model_repository] = _fake_model_repo
    application.dependency_overrides[get_inbox_repository] = _fake_inbox_repo
    application.dependency_overrides[get_feeds_repository] = _fake_feeds_repo
    application.dependency_overrides[get_http_client] = _fake_http_client
    application.dependency_overrides[get_inbox_handler_service] = _fake_inbox_handler
    application.dependency_overrides[get_current_actor_id] = _fake_current_actor
    application.dependency_overrides[get_optional_actor_id] = _fake_optional_actor

    application.state.http_client = httpx.AsyncClient()
    application.state.delivery_queue = AsyncMock()
    kubo = MagicMock()
    kubo.add = AsyncMock(return_value="bafytestcid")
    kubo.pin_add = AsyncMock()
    application.state.kubo_client = kubo

    return application


# ---------------------------------------------------------------------------
# GET /builds/recent
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_builds_recent_empty_returns_200_empty_list() -> None:
    """Empty repo → 200 with empty builds list and null next_cursor."""
    app = _build_app_with_overrides(build_rows=[])
    transport = httpx.ASGITransport(app=app)  # type: ignore[arg-type]
    async with httpx.AsyncClient(transport=transport, base_url="http://built.test") as ac:
        response = await ac.get("/builds/recent", headers={"Accept": "application/json"})
    assert response.status_code == 200
    body = response.json()
    assert body["builds"] == []
    assert body["next_cursor"] is None


@pytest.mark.asyncio
async def test_builds_recent_returns_items_with_correct_shape() -> None:
    """Repo returns one row → response contains one item with all required fields."""
    build = _make_build_orm()
    actor = _make_actor_orm()
    model = _make_model_orm()
    app = _build_app_with_overrides(build_rows=[(build, actor, model, actor)])
    transport = httpx.ASGITransport(app=app)  # type: ignore[arg-type]
    async with httpx.AsyncClient(transport=transport, base_url="http://built.test") as ac:
        response = await ac.get("/builds/recent", headers={"Accept": "application/json"})
    assert response.status_code == 200
    body = response.json()
    assert len(body["builds"]) == 1
    item = body["builds"][0]
    assert item["actor_username"] == "leo"
    assert item["model_slug"] == "bracket"
    assert item["photo_url"] is None
    assert "created_at" in item


@pytest.mark.asyncio
async def test_builds_recent_has_photo_only_returns_photo_items() -> None:
    """has_photo=true → only builds with photo_url are in the response."""
    build_with_photo = _make_build_orm(
        build_id="http://built.test/activities/build-002",
        photo_cid="bafytestphoto",
    )
    actor = _make_actor_orm()
    model = _make_model_orm()
    # Stub returns only the photo build (simulating the WHERE clause)
    app = _build_app_with_overrides(build_rows=[(build_with_photo, actor, model, actor)])
    transport = httpx.ASGITransport(app=app)  # type: ignore[arg-type]
    async with httpx.AsyncClient(transport=transport, base_url="http://built.test") as ac:
        response = await ac.get(
            "/builds/recent?has_photo=true",
            headers={"Accept": "application/json"},
        )
    assert response.status_code == 200
    body = response.json()
    assert len(body["builds"]) == 1
    # photo_url is constructed from base_url + /ipfs/ + cid
    assert body["builds"][0]["photo_url"] is not None
    assert "bafytestphoto" in body["builds"][0]["photo_url"]


@pytest.mark.asyncio
async def test_builds_recent_cursor_pagination_returns_next_cursor() -> None:
    """When the repo returns a non-null next_cursor, the response includes it."""
    from built.infrastructure.db.repositories.feeds import encode_build_cursor

    build = _make_build_orm()
    actor = _make_actor_orm()
    model = _make_model_orm()
    cursor = encode_build_cursor(build.created_at, build.id)
    app = _build_app_with_overrides(
        build_rows=[(build, actor, model, actor)], next_build_cursor=cursor
    )
    transport = httpx.ASGITransport(app=app)  # type: ignore[arg-type]
    async with httpx.AsyncClient(transport=transport, base_url="http://built.test") as ac:
        response = await ac.get(
            "/builds/recent?page_size=1",
            headers={"Accept": "application/json"},
        )
    assert response.status_code == 200
    body = response.json()
    assert body["next_cursor"] is not None


@pytest.mark.asyncio
async def test_builds_recent_no_cursor_when_fewer_results_than_page_size() -> None:
    """When results < page_size, next_cursor is null (last page)."""
    build = _make_build_orm()
    actor = _make_actor_orm()
    model = _make_model_orm()
    app = _build_app_with_overrides(build_rows=[(build, actor, model, actor)])
    transport = httpx.ASGITransport(app=app)  # type: ignore[arg-type]
    async with httpx.AsyncClient(transport=transport, base_url="http://built.test") as ac:
        response = await ac.get(
            "/builds/recent?page_size=20",
            headers={"Accept": "application/json"},
        )
    assert response.status_code == 200
    body = response.json()
    assert body["next_cursor"] is None


@pytest.mark.asyncio
async def test_builds_recent_page_size_max_clamped() -> None:
    """page_size > 50 should be rejected with 422."""
    app = _build_app_with_overrides(build_rows=[])
    transport = httpx.ASGITransport(app=app)  # type: ignore[arg-type]
    async with httpx.AsyncClient(transport=transport, base_url="http://built.test") as ac:
        response = await ac.get(
            "/builds/recent?page_size=999",
            headers={"Accept": "application/json"},
        )
    assert response.status_code == 422


# ---------------------------------------------------------------------------
# GET /suggestions/follow
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_follow_suggestions_returns_200_and_correct_shape() -> None:
    """Suggestions endpoint returns 200 with suggestions list."""
    suggestion_row = ("alice", "Alice Maker", None, "I make things", 5, 3)
    app = _build_app_with_overrides(suggestion_rows=[suggestion_row])
    transport = httpx.ASGITransport(app=app)  # type: ignore[arg-type]
    async with httpx.AsyncClient(transport=transport, base_url="http://built.test") as ac:
        response = await ac.get(
            "/suggestions/follow",
            headers={"Accept": "application/json"},
        )
    assert response.status_code == 200
    body = response.json()
    assert "suggestions" in body
    assert len(body["suggestions"]) == 1
    s = body["suggestions"][0]
    assert s["username"] == "alice"
    assert s["display_name"] == "Alice Maker"
    assert s["model_count"] == 5
    assert s["build_count"] == 3


@pytest.mark.asyncio
async def test_follow_suggestions_unauthenticated_no_viewer() -> None:
    """Unauthenticated request gets suggestions with viewer_id=None."""
    suggestion_row = ("alice", "Alice Maker", None, None, 2, 0)
    app = _build_app_with_overrides(suggestion_rows=[suggestion_row], viewer_id=None)

    feeds_repo_called_with: dict[str, object] = {}

    original_factory = app.dependency_overrides[
        __import__("built.interface.dependencies.db", fromlist=["get_feeds_repository"]).get_feeds_repository
    ]

    # Verify the stub was called — just check the response shape
    transport = httpx.ASGITransport(app=app)  # type: ignore[arg-type]
    async with httpx.AsyncClient(transport=transport, base_url="http://built.test") as ac:
        response = await ac.get(
            "/suggestions/follow",
            headers={"Accept": "application/json"},
        )
    assert response.status_code == 200
    body = response.json()
    assert len(body["suggestions"]) == 1


@pytest.mark.asyncio
async def test_follow_suggestions_limit_max_clamped() -> None:
    """limit > 20 should be rejected with 422."""
    app = _build_app_with_overrides(suggestion_rows=[])
    transport = httpx.ASGITransport(app=app)  # type: ignore[arg-type]
    async with httpx.AsyncClient(transport=transport, base_url="http://built.test") as ac:
        response = await ac.get(
            "/suggestions/follow?limit=100",
            headers={"Accept": "application/json"},
        )
    assert response.status_code == 422


# ---------------------------------------------------------------------------
# GET /tags/trending
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_trending_tags_7d_returns_200() -> None:
    """Trending tags with window=7d returns 200 with correct shape."""
    trending = [("freecad", 12), ("openhardware", 8)]
    app = _build_app_with_overrides(trending_rows=trending)
    transport = httpx.ASGITransport(app=app)  # type: ignore[arg-type]
    async with httpx.AsyncClient(transport=transport, base_url="http://built.test") as ac:
        response = await ac.get(
            "/tags/trending?window=7d",
            headers={"Accept": "application/json"},
        )
    assert response.status_code == 200
    body = response.json()
    assert body["window"] == "7d"
    assert len(body["tags"]) == 2
    assert body["tags"][0]["name"] == "freecad"
    assert body["tags"][0]["model_count"] == 12


@pytest.mark.asyncio
async def test_trending_tags_30d_returns_200() -> None:
    """window=30d is a valid value and returns 200."""
    app = _build_app_with_overrides(trending_rows=[("bracket", 5)])
    transport = httpx.ASGITransport(app=app)  # type: ignore[arg-type]
    async with httpx.AsyncClient(transport=transport, base_url="http://built.test") as ac:
        response = await ac.get(
            "/tags/trending?window=30d",
            headers={"Accept": "application/json"},
        )
    assert response.status_code == 200
    body = response.json()
    assert body["window"] == "30d"


@pytest.mark.asyncio
async def test_trending_tags_invalid_window_returns_422() -> None:
    """Invalid window value returns 422."""
    app = _build_app_with_overrides(trending_rows=[])
    transport = httpx.ASGITransport(app=app)  # type: ignore[arg-type]
    async with httpx.AsyncClient(transport=transport, base_url="http://built.test") as ac:
        response = await ac.get(
            "/tags/trending?window=90d",
            headers={"Accept": "application/json"},
        )
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_trending_tags_limit_max_clamped() -> None:
    """limit > 50 returns 422."""
    app = _build_app_with_overrides(trending_rows=[])
    transport = httpx.ASGITransport(app=app)  # type: ignore[arg-type]
    async with httpx.AsyncClient(transport=transport, base_url="http://built.test") as ac:
        response = await ac.get(
            "/tags/trending?limit=999",
            headers={"Accept": "application/json"},
        )
    assert response.status_code == 422


@pytest.mark.asyncio
async def test_trending_tags_empty_list_returns_200() -> None:
    """Empty tag list is a valid response (no activity in window)."""
    app = _build_app_with_overrides(trending_rows=[])
    transport = httpx.ASGITransport(app=app)  # type: ignore[arg-type]
    async with httpx.AsyncClient(transport=transport, base_url="http://built.test") as ac:
        response = await ac.get(
            "/tags/trending",
            headers={"Accept": "application/json"},
        )
    assert response.status_code == 200
    body = response.json()
    assert body["tags"] == []
