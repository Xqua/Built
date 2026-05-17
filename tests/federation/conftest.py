"""Federation smoke test fixtures.

Two isolated FastAPI app instances — A (a.built.local) and B (b.built.local) —
each backed by a separate SQLAlchemy in-memory SQLite database.  IPFS is
mocked.  The delivery queue is mocked so delivery is direct rather than
through ARQ.

Why SQLite instead of Postgres:
    The federation smoke tests exercise the *protocol*, not the storage backend.
    Integration tests (tests/integration/) run against real Postgres with
    testcontainers.  Using SQLite here keeps the federation suite fast and
    self-contained, consistent with the playbook note that "real Postgres is for
    integration tests" (playbook/03-testing.md §Federation smoke tests).

    One consequence: the Postgres-specific GIN indexes and ``plainto_tsquery``
    in ModelRepository.search() will not be exercised here.  The search step
    (Step 7) therefore uses a direct SQL query rather than calling search().

Cross-instance HTTP:
    The InboxProcessor calls ``fetch_public_key`` which makes HTTP GET to the
    sender's actor URL.  Both apps share a ``TwoInstanceClient`` stored on
    ``app.state.http_client`` that routes requests back into the ASGI apps
    rather than over real TCP sockets.  See two_instance_client.py.

Env vars:
    Settings is a module-level singleton in the built package, so we cannot
    have two distinct Settings objects in the same process.  Instead, we set the
    env vars to neutral test values (instance_domain="built.test" from the unit
    conftest) and override ``settings.instance_domain`` dynamically on the
    dependency in each app via ``dependency_overrides``.

    The instance-specific domain is injected by overriding the ``get_settings``
    dependency so each app sees its own domain string.
"""

from __future__ import annotations

import os
from collections.abc import AsyncGenerator
from datetime import UTC, datetime
from typing import Any
from unittest.mock import AsyncMock, MagicMock

import httpx
import pytest
import pytest_asyncio
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

# ---------------------------------------------------------------------------
# Env vars — must be set before the built package is imported.
# All suites share the same process so we use setdefault; the unit conftest
# already covers most of these.
# ---------------------------------------------------------------------------
os.environ.setdefault("INSTANCE_DOMAIN", "built.test")
os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://u:p@localhost/built")
os.environ.setdefault("REDIS_URL", "redis://localhost")
os.environ.setdefault("KUBO_API_URL", "http://localhost:5001")
os.environ.setdefault("KUBO_GATEWAY_URL", "http://localhost:8080")
os.environ.setdefault("SECRET_KEY", "federation-smoke-test-secret-key")
os.environ.setdefault("DEBUG", "true")  # enables http:// base_url in settings.base_url

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------
DOMAIN_A = "a.built.local"
DOMAIN_B = "b.built.local"
BASE_A = f"http://{DOMAIN_A}"
BASE_B = f"http://{DOMAIN_B}"


# ---------------------------------------------------------------------------
# Per-instance SQLite engine helpers
# ---------------------------------------------------------------------------

def _make_sqlite_engine(db_name: str):  # type: ignore[no-untyped-def]
    """Return a fresh async SQLite engine backed by a named in-memory database.

    Using ?check_same_thread=false is required for async use.
    Each call with a different ``db_name`` gets its own independent database.
    """
    url = f"sqlite+aiosqlite:///file:{db_name}?mode=memory&cache=shared&uri=true"
    return create_async_engine(url, echo=False, connect_args={"check_same_thread": False})


async def _create_tables(engine: Any) -> None:  # type: ignore[no-untyped-def]
    """Create all ORM tables in the given engine using SQLAlchemy metadata.

    The ``ix_models_fts`` GIN index uses ``func.to_tsvector()`` which is a
    PostgreSQL-only function and will raise ``OperationalError`` on SQLite.
    We temporarily remove that index from the metadata before calling
    ``create_all``, then restore it so the main codebase is not affected.

    Similarly, the ``ix_delivery_queue_next`` partial index uses the
    ``postgresql_where`` keyword which SQLite silently ignores at the DDL
    level (no need to strip it).
    """
    from built.infrastructure.db.base import Base

    # Ensure all ORM models are registered on Base.metadata.
    import built.infrastructure.db.models  # noqa: F401

    from sqlalchemy import Table

    models_table: Table | None = Base.metadata.tables.get("models")
    fts_index = None
    if models_table is not None:
        # Find and temporarily detach the FTS index so SQLite does not try to
        # emit ``CREATE INDEX ... ON models (to_tsvector(...))``.
        for idx in list(models_table.indexes):
            if idx.name == "ix_models_fts":
                fts_index = idx
                models_table.indexes.discard(idx)
                break

    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
    finally:
        # Restore the index so the rest of the codebase sees a complete metadata.
        if fts_index is not None and models_table is not None:
            models_table.indexes.add(fts_index)


# ---------------------------------------------------------------------------
# Fake dependency factories shared by both instances
# ---------------------------------------------------------------------------

def _make_session_factory(engine: Any) -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(
        bind=engine, autocommit=False, autoflush=False, expire_on_commit=False
    )


def _make_actor_orm(
    *,
    username: str,
    domain: str,
    public_key_pem: str,
    private_key_pem: str,
) -> Any:  # type: ignore[no-untyped-def]
    """Build an ActorORM instance without persisting it."""
    from built.infrastructure.db.models import ActorORM

    base_url = f"http://{domain}"
    actor_id = f"{base_url}/users/{username}"
    now = datetime(2026, 1, 15, 10, 0, 0, tzinfo=UTC)
    return ActorORM(
        id=actor_id,
        username=username,
        domain=domain,
        display_name=f"{username.capitalize()} Builder",
        bio=None,
        inbox_url=f"{actor_id}/inbox",
        outbox_url=f"{actor_id}/outbox",
        followers_url=f"{actor_id}/followers",
        following_url=f"{actor_id}/following",
        public_key_pem=public_key_pem,
        private_key_pem=private_key_pem,
        is_local=True,
        password_hash=None,
        avatar_url=None,
        created_at=now,
        updated_at=now,
    )


# ---------------------------------------------------------------------------
# App factory
# ---------------------------------------------------------------------------

def _create_instance_app(
    *,
    domain: str,
    session_factory: async_sessionmaker[AsyncSession],
    http_client: Any,  # TwoInstanceClient — injected after both apps are built
) -> Any:  # type: ignore[no-untyped-def]
    """Create a FastAPI app configured for ``domain``.

    Dependency overrides wire up:
    - ``get_db``         → session from the instance's own SQLite engine
    - ``get_settings``   → a Settings-like object with the correct domain
    - ``get_actor_repository``, ``get_inbox_repository``, etc.
    - ``get_http_client``  → shared TwoInstanceClient for cross-instance fetches
    - ``get_delivery_queue``  → AsyncMock (delivery not yet wired)
    - ``get_inbox_handler_service``  → real InboxProcessor (exercises the full
                                       signature-verification path)

    Note: ``http_client`` may be a placeholder at build time; it is replaced via
    ``app.state.http_client`` after both apps are instantiated.  The dependency
    ``get_http_client`` reads from ``request.app.state.http_client``, so the
    later assignment takes effect automatically.
    """
    from built.interface.api.app import create_app
    from built.interface.dependencies.actors import get_http_client, get_settings
    from built.interface.dependencies.db import get_db
    from built.interface.dependencies.federation import (
        get_delivery_queue,
        get_inbox_processor,
    )

    app = create_app()

    # ---- database ----

    async def _fake_get_db() -> AsyncGenerator[AsyncSession, None]:
        async with session_factory() as session:
            yield session

    # ---- settings ----

    # We cannot have two Settings singletons, so we patch get_settings to return
    # an object that reports the correct domain for this instance.
    from built.infrastructure.config import Settings

    # Build a settings override by copying the module-level singleton and
    # overriding just the domain-sensitive fields.
    import copy

    instance_settings = copy.copy(Settings())  # type: ignore[call-arg]
    object.__setattr__(instance_settings, "instance_domain", domain)

    def _fake_get_settings() -> Settings:
        return instance_settings  # type: ignore[return-value]

    # ---- repositories (use the real implementations against SQLite) ----
    # We do NOT override get_actor_repository, get_model_repository, etc.
    # The real implementations take DatabaseDep (which resolves to _fake_get_db),
    # so they automatically use the same per-request session as the route's db.
    # This is essential for transactional correctness: all writes within a request
    # must share a session so the route-level commit persists everything.

    from built.infrastructure.db.repositories.actors import ActorRepository
    from built.infrastructure.db.repositories.inbox import InboxRepository
    from built.infrastructure.db.repositories.models import ModelRepository
    from built.infrastructure.db.repositories.moderation import ModerationRepository

    # ---- delivery queue (stub — tests deliver manually) ----

    def _fake_get_delivery_queue(request: Any) -> AsyncMock:
        return request.app.state.delivery_queue

    # ---- inbox handler (real InboxProcessor so HTTP Sig path is exercised) ----
    # Override only get_inbox_processor so the InboxProcessor gets the per-instance
    # http_client from app.state.  get_inbox_handler_service is NOT overridden —
    # the real implementation uses InboxProcessorDep (Annotated with Depends) so
    # FastAPI correctly resolves the overridden get_inbox_processor automatically.
    #
    # Important: this module has ``from __future__ import annotations`` which causes
    # all annotations to be stored as strings (lazy evaluation).  FastAPI resolves
    # annotations via typing.get_type_hints(), which needs the enclosing globals to
    # look up names — but local imports inside a function are NOT in the module
    # globals, so the Annotated[..., Depends(...)] types would be unresolvable
    # strings and FastAPI would treat the parameters as query params.
    #
    # Fix: explicitly set __annotations__ on the override function with the actual
    # Annotated objects (not strings) after defining the function.

    from built.infrastructure.federation.inbox import InboxProcessor
    from built.interface.dependencies.actors import HttpClientDep
    from built.interface.dependencies.db import (
        ActorRepoDep,
        InboxRepoDep,
        ModelRepoDep,
        ModerationRepoDep,
    )

    def _fake_get_inbox_processor(
        actor_repo,  # type: ignore[no-untyped-def]
        model_repo,
        inbox_repo,
        http_client,
        moderation_repo,
    ) -> InboxProcessor:
        return InboxProcessor(
            actor_repo=actor_repo,
            model_repo=model_repo,
            inbox_repo=inbox_repo,
            http_client=http_client,
            key_cache={},
            moderation_repo=moderation_repo,
        )

    # Override __annotations__ with actual Annotated objects so FastAPI's
    # get_type_hints() returns the correct Depends-wrapped types.  This bypasses
    # the from __future__ import annotations string-ification for this specific
    # override function.
    _fake_get_inbox_processor.__annotations__ = {
        "actor_repo": ActorRepoDep,
        "model_repo": ModelRepoDep,
        "inbox_repo": InboxRepoDep,
        "http_client": HttpClientDep,
        "moderation_repo": ModerationRepoDep,
        "return": InboxProcessor,
    }

    # Wire all overrides.
    # Note: get_actor_repository, get_model_repository, get_inbox_repository, and
    # get_moderation_repository are NOT overridden here.  Their real implementations
    # each take DatabaseDep, which resolves through the overridden get_db (_fake_get_db).
    # FastAPI's DI system reuses the same yielded session within a request, so all
    # repos and the route's own db share one session — required for the route's
    # commit() to persist all writes.
    app.dependency_overrides[get_db] = _fake_get_db
    app.dependency_overrides[get_settings] = _fake_get_settings
    app.dependency_overrides[get_delivery_queue] = _fake_get_delivery_queue
    app.dependency_overrides[get_inbox_processor] = _fake_get_inbox_processor

    # app.state — populated now; http_client will be overwritten after both apps exist.
    app.state.http_client = http_client
    app.state.delivery_queue = AsyncMock()
    app.state.kubo_client = MagicMock()

    return app


# ---------------------------------------------------------------------------
# Session-scoped two-instance fixture
# ---------------------------------------------------------------------------

@pytest_asyncio.fixture(scope="module")
async def two_instances() -> AsyncGenerator[dict[str, Any], None]:  # type: ignore[misc]
    """Spin up two isolated FastAPI app instances and yield a dict with:

        {
            "app_a": FastAPI,   # instance A (a.built.local)
            "app_b": FastAPI,   # instance B (b.built.local)
            "client_a": httpx.AsyncClient,  # ASGI transport to app_a
            "client_b": httpx.AsyncClient,  # ASGI transport to app_b
            "engine_a": AsyncEngine,
            "engine_b": AsyncEngine,
            "session_factory_a": async_sessionmaker,
            "session_factory_b": async_sessionmaker,
            "router": TwoInstanceClient,  # routes by domain
        }

    Both apps share the same ``TwoInstanceClient`` as their ``http_client`` so
    cross-instance key fetches (e.g., A fetching B's actor public key) are
    resolved through ASGI rather than over real TCP sockets.
    """
    from tests.federation.two_instance_client import TwoInstanceClient

    # 1. Create engines and tables.
    engine_a = _make_sqlite_engine("fed_test_a")
    engine_b = _make_sqlite_engine("fed_test_b")
    await _create_tables(engine_a)
    await _create_tables(engine_b)

    sf_a = _make_session_factory(engine_a)
    sf_b = _make_session_factory(engine_b)

    # 2. Build apps with a placeholder http_client.
    placeholder = httpx.AsyncClient()  # replaced below

    app_a = _create_instance_app(domain=DOMAIN_A, session_factory=sf_a, http_client=placeholder)
    app_b = _create_instance_app(domain=DOMAIN_B, session_factory=sf_b, http_client=placeholder)

    # 3. Build the routing client now that both apps exist.
    router = TwoInstanceClient(app_a, app_b, DOMAIN_A, DOMAIN_B)

    # 4. Point both apps at the routing client.
    app_a.state.http_client = router
    app_b.state.http_client = router

    # 5. Build per-instance ASGI clients for test assertions.
    from httpx import ASGITransport

    client_a = httpx.AsyncClient(transport=ASGITransport(app=app_a), base_url=BASE_A)
    client_b = httpx.AsyncClient(transport=ASGITransport(app=app_b), base_url=BASE_B)

    yield {
        "app_a": app_a,
        "app_b": app_b,
        "client_a": client_a,
        "client_b": client_b,
        "engine_a": engine_a,
        "engine_b": engine_b,
        "session_factory_a": sf_a,
        "session_factory_b": sf_b,
        "router": router,
    }

    # Teardown.
    await client_a.aclose()
    await client_b.aclose()
    await router.aclose()
    await placeholder.aclose()
    await engine_a.dispose()
    await engine_b.dispose()


# ---------------------------------------------------------------------------
# Convenience fixtures
# ---------------------------------------------------------------------------

@pytest.fixture(scope="module")
def client_a(two_instances: dict[str, Any]) -> httpx.AsyncClient:
    return two_instances["client_a"]  # type: ignore[return-value]


@pytest.fixture(scope="module")
def client_b(two_instances: dict[str, Any]) -> httpx.AsyncClient:
    return two_instances["client_b"]  # type: ignore[return-value]


@pytest_asyncio.fixture(scope="module")
async def seeded_actors(
    two_instances: dict[str, Any],
) -> dict[str, Any]:
    """Seed a local actor on each instance and return their ORM objects + keypairs.

    Returns:
        {
            "alice":  ActorORM (local on A),
            "bob":    ActorORM (local on B),
            "alice_private_pem": str,
            "bob_private_pem":   str,
        }
    """
    from built.infrastructure.federation.signatures import generate_rsa_keypair

    alice_private_pem, alice_public_pem = generate_rsa_keypair()
    bob_private_pem, bob_public_pem = generate_rsa_keypair()

    alice_orm = _make_actor_orm(
        username="alice",
        domain=DOMAIN_A,
        public_key_pem=alice_public_pem,
        private_key_pem=alice_private_pem,
    )
    bob_orm = _make_actor_orm(
        username="bob",
        domain=DOMAIN_B,
        public_key_pem=bob_public_pem,
        private_key_pem=bob_private_pem,
    )

    sf_a = two_instances["session_factory_a"]
    sf_b = two_instances["session_factory_b"]

    async with sf_a() as session_a:
        session_a.add(alice_orm)
        await session_a.commit()
        await session_a.refresh(alice_orm)

    async with sf_b() as session_b:
        session_b.add(bob_orm)
        await session_b.commit()
        await session_b.refresh(bob_orm)

    return {
        "alice": alice_orm,
        "bob": bob_orm,
        "alice_private_pem": alice_private_pem,
        "bob_private_pem": bob_private_pem,
    }
