"""Unit tests for the get_current_actor_id FastAPI dependency.

Covers the 401 error paths in
``src/built/interface/dependencies/auth.py``:
- missing Authorization header
- header that does not start with "Bearer "
- failed token verification (ValueError from AuthService)
"""

from unittest.mock import AsyncMock, MagicMock

import pytest
from fastapi import HTTPException

from built.interface.dependencies.auth import get_current_actor_id


@pytest.mark.asyncio
async def test_missing_authorization_header_raises_401() -> None:
    """No Authorization header → 401 with descriptive message."""
    auth_service = MagicMock()
    with pytest.raises(HTTPException) as exc_info:
        await get_current_actor_id(authorization=None, auth_service=auth_service)
    assert exc_info.value.status_code == 401
    assert "Missing or invalid" in exc_info.value.detail


@pytest.mark.asyncio
async def test_authorization_header_without_bearer_prefix_raises_401() -> None:
    """Authorization header that does not start with 'Bearer ' → 401."""
    auth_service = MagicMock()
    with pytest.raises(HTTPException) as exc_info:
        await get_current_actor_id(authorization="Token abc123", auth_service=auth_service)
    assert exc_info.value.status_code == 401
    assert "Missing or invalid" in exc_info.value.detail


@pytest.mark.asyncio
async def test_failed_token_verification_raises_401() -> None:
    """AuthService.verify_token raising ValueError → 401 with the error message."""
    auth_service = MagicMock()
    auth_service.verify_token = AsyncMock(side_effect=ValueError("invalid or expired token"))
    with pytest.raises(HTTPException) as exc_info:
        await get_current_actor_id(authorization="Bearer bad.token.here", auth_service=auth_service)
    assert exc_info.value.status_code == 401
    assert "invalid or expired token" in exc_info.value.detail


@pytest.mark.asyncio
async def test_valid_token_returns_actor_id() -> None:
    """Happy-path: valid Bearer token → actor_id string returned."""
    auth_service = MagicMock()
    auth_service.verify_token = AsyncMock(return_value="actor-uuid-123")
    result = await get_current_actor_id(
        authorization="Bearer valid.token", auth_service=auth_service
    )
    assert result == "actor-uuid-123"
    auth_service.verify_token.assert_awaited_once_with("valid.token")
