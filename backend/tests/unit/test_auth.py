"""Unit tests for AuthService."""

from datetime import UTC, datetime
from unittest.mock import AsyncMock, MagicMock

import pytest

from built.application.actors.auth import AuthService
from built.application.actors.auth import _ph as _pwd_context
from built.infrastructure.db.models import ActorORM


def _make_settings(secret: str = "test-secret-key-for-jwt-signing") -> MagicMock:
    cfg = MagicMock()
    cfg.secret_key = secret
    cfg.instance_domain = "built.test"
    cfg.base_url = "https://built.test"
    return cfg


def _make_orm_actor(username: str, password: str) -> ActorORM:
    actor_id = f"https://built.test/users/{username}"
    now = datetime.now(UTC)
    return ActorORM(
        id=actor_id,
        username=username,
        domain="built.test",
        display_name=username.capitalize(),
        bio=None,
        inbox_url=f"{actor_id}/inbox",
        outbox_url=f"{actor_id}/outbox",
        followers_url=f"{actor_id}/followers",
        following_url=f"{actor_id}/following",
        public_key_pem="-----BEGIN PUBLIC KEY-----\nfake\n-----END PUBLIC KEY-----",
        private_key_pem=None,
        is_local=True,
        password_hash=_pwd_context.hash(password),
        avatar_url=None,
        created_at=now,
        updated_at=now,
    )


@pytest.mark.asyncio
async def test_login_correct_credentials_returns_non_empty_token() -> None:
    """login() with valid credentials returns a non-empty JWT string."""
    password = "correctpassword123"
    orm = _make_orm_actor("leo", password)

    repo = AsyncMock()
    repo.get_local_by_username.return_value = orm

    svc = AuthService(actor_repo=repo, settings=_make_settings())
    token = await svc.login("leo", password)

    assert isinstance(token, str)
    assert len(token) > 0
    # JWTs have three dot-separated parts.
    assert token.count(".") == 2


@pytest.mark.asyncio
async def test_login_wrong_password_raises_value_error() -> None:
    """login() with incorrect password raises ValueError."""
    orm = _make_orm_actor("leo", "correctpassword123")

    repo = AsyncMock()
    repo.get_local_by_username.return_value = orm

    svc = AuthService(actor_repo=repo, settings=_make_settings())
    with pytest.raises(ValueError, match="invalid"):
        await svc.login("leo", "wrongpassword")


@pytest.mark.asyncio
async def test_verify_token_returns_correct_actor_id() -> None:
    """verify_token() with a valid token returns the actor_id encoded in the sub claim."""
    password = "mypassword12345"
    orm = _make_orm_actor("alice", password)

    repo = AsyncMock()
    repo.get_local_by_username.return_value = orm

    svc = AuthService(actor_repo=repo, settings=_make_settings())
    token = await svc.login("alice", password)
    actor_id = await svc.verify_token(token)

    assert actor_id == orm.id


@pytest.mark.asyncio
async def test_verify_token_tampered_raises_value_error() -> None:
    """verify_token() with a tampered token raises ValueError."""
    password = "mypassword12345"
    orm = _make_orm_actor("alice", password)

    repo = AsyncMock()
    repo.get_local_by_username.return_value = orm

    svc = AuthService(actor_repo=repo, settings=_make_settings())
    token = await svc.login("alice", password)

    # Tamper with the payload part of the JWT.
    parts = token.split(".")
    tampered = parts[0] + "." + parts[1] + "TAMPERED" + "." + parts[2]

    with pytest.raises(ValueError, match="invalid or expired"):
        await svc.verify_token(tampered)
