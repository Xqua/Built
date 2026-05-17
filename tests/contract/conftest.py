"""Contract test fixtures.

Sets up a FastAPI ASGI test client backed by the real ``create_app()`` factory.
No live database or kubo node is required for the stub-backed contract suite —
the env vars below satisfy the Settings validator without a real connection.

When the stubs are replaced with real repositories the fixtures here will be
augmented with testcontainers setup (see playbook/03-testing.md §Standard fixtures).
"""

import os

import httpx
import pytest
import pytest_asyncio

# ---------------------------------------------------------------------------
# Env vars — must be set before Settings is instantiated (i.e. before the
# built package is imported).  pytest collects conftest.py before test modules
# so this runs early enough.
# ---------------------------------------------------------------------------
os.environ.setdefault("INSTANCE_DOMAIN", "built.test")
os.environ.setdefault("DATABASE_URL", "postgresql+asyncpg://u:p@localhost/built")
os.environ.setdefault("REDIS_URL", "redis://localhost")
os.environ.setdefault("KUBO_API_URL", "http://localhost:5001")
os.environ.setdefault("KUBO_GATEWAY_URL", "http://localhost:8080")
os.environ.setdefault("SECRET_KEY", "test-secret-for-contract")
os.environ.setdefault("DEBUG", "true")  # enables http:// base_url


@pytest.fixture(scope="module")
def app():
    """FastAPI application instance shared across all tests in the module."""
    from built.interface.api.app import create_app

    return create_app()


@pytest_asyncio.fixture(scope="module")
async def client(app):
    """Async HTTP client using ASGI transport — no real socket required."""
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(
        transport=transport,
        base_url="http://built.test",
    ) as ac:
        yield ac
