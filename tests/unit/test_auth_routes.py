"""Unit tests for the /auth router endpoints.

Tests the signup and login HTTP handlers by overriding FastAPI dependencies
with mocks — no real DB or crypto needed.
"""

from unittest.mock import AsyncMock, MagicMock

import httpx
import pytest

from built.interface.api.app import create_app
from built.interface.dependencies.actors import get_auth_service, get_signup_service
from built.interface.dependencies.db import get_db


def _make_app_with_auth_mocks(
    signup_svc: object,
    auth_svc: object,
) -> object:
    """Build a FastAPI app wired with fake signup and auth service."""
    application = create_app()

    async def _fake_get_db():  # type: ignore[return]
        session = AsyncMock()
        session.commit = AsyncMock()
        yield session

    application.dependency_overrides[get_db] = _fake_get_db
    application.dependency_overrides[get_signup_service] = lambda: signup_svc
    application.dependency_overrides[get_auth_service] = lambda: auth_svc

    # Minimal app.state values to satisfy lifespan-dependent dependencies.
    application.state.http_client = httpx.AsyncClient()
    application.state.delivery_queue = AsyncMock()
    kubo = MagicMock()
    application.state.kubo_client = kubo

    return application


@pytest.mark.asyncio
async def test_login_success_returns_200_with_token() -> None:
    """POST /auth/login with valid credentials returns 200 and a token."""
    auth_svc = AsyncMock()
    auth_svc.login = AsyncMock(return_value="mock.jwt.token")

    signup_svc = AsyncMock()

    app = _make_app_with_auth_mocks(signup_svc, auth_svc)

    transport = httpx.ASGITransport(app=app)  # type: ignore[arg-type]
    async with httpx.AsyncClient(transport=transport, base_url="http://built.test") as client:
        response = await client.post(
            "/auth/login",
            json={"username": "leo", "password": "validpassword123"},
        )

    assert response.status_code == 200
    data = response.json()
    assert data["access_token"] == "mock.jwt.token"
    assert data["token_type"] == "bearer"


@pytest.mark.asyncio
async def test_signup_success_returns_201_with_token() -> None:
    """POST /auth/signup with valid data returns 201 and a bearer token."""
    mock_actor = MagicMock()
    mock_actor.id = "http://built.test/users/newuser"

    signup_svc = AsyncMock()
    signup_svc.signup = AsyncMock(return_value=mock_actor)

    auth_svc = AsyncMock()
    auth_svc.login = AsyncMock(return_value="signup.jwt.token")

    app = _make_app_with_auth_mocks(signup_svc, auth_svc)

    transport = httpx.ASGITransport(app=app)  # type: ignore[arg-type]
    async with httpx.AsyncClient(transport=transport, base_url="http://built.test") as client:
        response = await client.post(
            "/auth/signup",
            json={
                "username": "newuser",
                "display_name": "New User",
                "password": "validpassword123",
            },
        )

    assert response.status_code == 201
    data = response.json()
    assert data["access_token"] == "signup.jwt.token"
    assert data["token_type"] == "bearer"
    assert data["actor_id"] == "http://built.test/users/newuser"


@pytest.mark.asyncio
async def test_signup_validation_error_returns_422() -> None:
    """POST /auth/signup with a non-'already taken' ValueError returns 422."""
    signup_svc = AsyncMock()
    signup_svc.signup = AsyncMock(side_effect=ValueError("password too short"))

    auth_svc = AsyncMock()

    app = _make_app_with_auth_mocks(signup_svc, auth_svc)

    transport = httpx.ASGITransport(app=app)  # type: ignore[arg-type]
    async with httpx.AsyncClient(transport=transport, base_url="http://built.test") as client:
        response = await client.post(
            "/auth/signup",
            json={
                "username": "newuser",
                "display_name": "New User",
                "password": "validpassword123",
            },
        )

    assert response.status_code == 422
    assert "password too short" in response.json()["detail"]
