"""Additional unit tests for AuthService — covers branches missing from test_auth.py."""

from datetime import UTC, datetime
from unittest.mock import AsyncMock

import pytest

from built.application.actors.auth import AuthService
from built.application.actors.auth import _ph as _pwd_context
from built.infrastructure.db.models import ActorORM


def _make_settings() -> object:
    from unittest.mock import MagicMock

    cfg = MagicMock()
    cfg.secret_key = "test-secret-key-for-additional-tests"
    return cfg


def _make_orm_actor(*, username: str = "alice", password: str = "pass") -> ActorORM:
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
        public_key_pem="pub",
        private_key_pem=None,
        is_local=True,
        password_hash=_pwd_context.hash(password),
        avatar_url=None,
        created_at=now,
        updated_at=now,
    )


@pytest.mark.asyncio
async def test_login_unknown_user_raises_value_error() -> None:
    """login() raises ValueError when the username does not exist."""
    repo = AsyncMock()
    repo.get_local_by_username.return_value = None

    svc = AuthService(actor_repo=repo, settings=_make_settings())

    with pytest.raises(ValueError, match="invalid"):
        await svc.login("nobody", "anypassword")


@pytest.mark.asyncio
async def test_login_actor_with_no_password_hash_raises() -> None:
    """login() raises ValueError when the actor has no password_hash (remote actor)."""
    actor_id = "https://built.test/users/remote"
    now = datetime.now(UTC)
    orm = ActorORM(
        id=actor_id,
        username="remote",
        domain="built.test",
        display_name="Remote",
        bio=None,
        inbox_url=f"{actor_id}/inbox",
        outbox_url=f"{actor_id}/outbox",
        followers_url=f"{actor_id}/followers",
        following_url=f"{actor_id}/following",
        public_key_pem="pub",
        private_key_pem=None,
        is_local=False,
        password_hash=None,
        avatar_url=None,
        created_at=now,
        updated_at=now,
    )

    repo = AsyncMock()
    repo.get_local_by_username.return_value = orm

    svc = AuthService(actor_repo=repo, settings=_make_settings())

    with pytest.raises(ValueError, match="invalid"):
        await svc.login("remote", "anypassword")


@pytest.mark.asyncio
async def test_verify_token_missing_sub_raises() -> None:
    """verify_token() raises ValueError when the token has no 'sub' claim."""
    import jwt

    settings = _make_settings()
    payload = {"exp": 9999999999, "iat": 1}
    token = jwt.encode(payload, settings.secret_key, algorithm="HS256")  # type: ignore[attr-defined]

    repo = AsyncMock()
    svc = AuthService(actor_repo=repo, settings=settings)

    with pytest.raises(ValueError, match="missing subject"):
        await svc.verify_token(token)
