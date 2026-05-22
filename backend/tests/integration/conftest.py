"""Integration test fixtures.

Session-scoped containers (PostgreSQL 16, kubo) are started once per test
session.  Each test gets a function-scoped ``db_session`` that rolls back
after the test, so no persistent state leaks between tests.

Container images are pulled on first run; subsequent runs reuse the local
Docker layer cache.  All fixtures are safe to import even when Docker is not
available — the containers are only started when a test that depends on them
is actually collected.
"""

import os
import time

import httpx
import pytest
import pytest_asyncio
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from testcontainers.core.generic import DockerContainer
from testcontainers.postgres import PostgresContainer

# ---------------------------------------------------------------------------
# Container fixtures (session-scoped — started once per test run)
# ---------------------------------------------------------------------------


@pytest.fixture(scope="session")
def postgres_container():
    """Start a real PostgreSQL 16 container for the session."""
    with PostgresContainer("postgres:16-alpine") as pg:
        yield pg


@pytest.fixture(scope="session")
def kubo_container():
    """Start a real kubo IPFS node for the session.

    We expose both the RPC API port (5001) and the HTTP gateway port (8080).
    The ``IPFS_PROFILE=test`` env var configures kubo for low-resource usage.
    """
    container = (
        DockerContainer("ipfs/kubo:latest")
        .with_exposed_ports(5001, 8080)
        .with_env("IPFS_PROFILE", "test")
    )
    with container as kubo:
        # kubo needs a few seconds to finish its daemon initialisation before
        # the RPC API is ready to accept requests.
        time.sleep(5)
        yield kubo


# ---------------------------------------------------------------------------
# Derived URL fixtures
# ---------------------------------------------------------------------------


@pytest.fixture(scope="session")
def db_url(postgres_container: PostgresContainer) -> str:
    """Async-compatible SQLAlchemy DSN pointing at the test Postgres container.

    testcontainers 4.x returns ``postgresql+psycopg2://...``.  We swap the
    driver to asyncpg so SQLAlchemy uses the async driver.
    """
    # Request URL without any driver suffix so we can set exactly +asyncpg.
    url: str = postgres_container.get_connection_url(driver=None)
    # url is now "postgresql://user:pass@host:port/db"
    return url.replace("postgresql://", "postgresql+asyncpg://", 1)


@pytest.fixture(scope="session")
def kubo_api_url(kubo_container: DockerContainer) -> str:
    port = kubo_container.get_exposed_port(5001)
    return f"http://localhost:{port}"


@pytest.fixture(scope="session")
def kubo_gateway_url(kubo_container: DockerContainer) -> str:
    port = kubo_container.get_exposed_port(8080)
    return f"http://localhost:{port}"


# ---------------------------------------------------------------------------
# Settings override — must be set before the Settings singleton is imported
# ---------------------------------------------------------------------------


@pytest.fixture(scope="session")
def settings_obj(db_url: str, kubo_api_url: str, kubo_gateway_url: str):
    """Patch env vars so the Settings singleton uses the test containers."""
    os.environ["INSTANCE_DOMAIN"] = "built.test"
    os.environ["DATABASE_URL"] = db_url
    os.environ["REDIS_URL"] = "redis://localhost"  # not used by integration tests
    os.environ["KUBO_API_URL"] = kubo_api_url
    os.environ["KUBO_GATEWAY_URL"] = kubo_gateway_url
    os.environ["SECRET_KEY"] = "integration-test-secret-key-32chars!!"
    os.environ["ADMIN_TOKEN"] = "integration-test-admin-token"
    os.environ["DEBUG"] = "true"  # enables http:// base_url

    # Re-construct settings from the patched environment.  We cannot simply
    # import the module-level ``settings`` singleton because it may have been
    # initialised by an earlier conftest with different values.
    from built.infrastructure.config import Settings

    return Settings()


# ---------------------------------------------------------------------------
# Database engine — runs Alembic migrations once at session start
# ---------------------------------------------------------------------------


@pytest_asyncio.fixture(scope="session", loop_scope="session")
async def engine(db_url: str, settings_obj):  # noqa: ARG001 — settings_obj forces env to be patched
    """Create an async engine and run all Alembic migrations from scratch.

    Migrations are run synchronously via Alembic's ``command.upgrade`` so that
    the full migration chain is exercised (not just ``create_all``).

    Alembic's env.py calls ``asyncio.run()`` internally.  Running that from
    inside a running event loop raises RuntimeError, so we offload the
    migration call to a worker thread (which has no running loop of its own).
    """

    # Run migrations with a plain psycopg2-compatible sync URL.
    # db_url is "postgresql+asyncpg://..." — strip the +asyncpg driver suffix so
    # Alembic (which uses a sync engine internally) can connect via psycopg2.
    sync_url = db_url.replace("postgresql+asyncpg://", "postgresql://", 1)

    from alembic import command
    from alembic.config import Config

    alembic_cfg = Config("alembic.ini")
    # Override the URL so Alembic does NOT read settings.database_url (which
    # would use whatever DATABASE_URL was set when env.py was first imported).
    alembic_cfg.set_main_option("sqlalchemy.url", sync_url)
    # Point Alembic at the correct migrations directory.
    alembic_cfg.set_main_option("script_location", "src/built/infrastructure/db/migrations")

    # Offload to a thread — asyncio.run() inside env.py needs a thread with no
    # running event loop.
    loop = __import__("asyncio").get_event_loop()
    await loop.run_in_executor(None, command.upgrade, alembic_cfg, "head")

    eng = create_async_engine(db_url, pool_pre_ping=True)
    yield eng
    await eng.dispose()


@pytest.fixture(scope="session")
def session_factory(engine):
    """Session factory bound to the integration test engine."""
    return async_sessionmaker(
        bind=engine,
        autocommit=False,
        autoflush=False,
        expire_on_commit=False,
    )


# ---------------------------------------------------------------------------
# Per-test database session (rolled back after each test)
# ---------------------------------------------------------------------------


@pytest_asyncio.fixture
async def db_session(session_factory: async_sessionmaker) -> AsyncSession:
    """Yield a fresh AsyncSession that is rolled back after each test.

    This guarantees test isolation without truncating tables between tests.
    """
    async with session_factory() as session:
        yield session
        await session.rollback()


# ---------------------------------------------------------------------------
# Shared HTTP client
# ---------------------------------------------------------------------------


@pytest_asyncio.fixture(scope="session", loop_scope="session")
async def http_client() -> httpx.AsyncClient:
    """Long-lived httpx client for the full test session."""
    async with httpx.AsyncClient(timeout=30.0) as client:
        yield client
