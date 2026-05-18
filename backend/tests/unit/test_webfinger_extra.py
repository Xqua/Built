"""Additional unit tests for WebFingerService — covers branches not in test_webfinger.py."""

from datetime import UTC, datetime
from unittest.mock import AsyncMock, MagicMock

import pytest

from built.application.actors.webfinger import WebFingerService
from built.infrastructure.db.models import ActorORM


def _make_settings(domain: str = "built.test") -> MagicMock:
    cfg = MagicMock()
    cfg.instance_domain = domain
    return cfg


def _make_actor_orm(username: str, domain: str = "built.test") -> ActorORM:
    actor_id = f"https://{domain}/users/{username}"
    now = datetime.now(UTC)
    return ActorORM(
        id=actor_id,
        username=username,
        domain=domain,
        display_name=username.capitalize(),
        bio=None,
        inbox_url=f"{actor_id}/inbox",
        outbox_url=f"{actor_id}/outbox",
        followers_url=f"{actor_id}/followers",
        following_url=f"{actor_id}/following",
        public_key_pem="pub",
        private_key_pem=None,
        is_local=True,
        password_hash=None,
        avatar_url=None,
        created_at=now,
        updated_at=now,
    )


@pytest.mark.asyncio
async def test_resolve_non_acct_uri_raises() -> None:
    """resolve() raises ValueError for non-acct: URIs."""
    repo = AsyncMock()
    svc = WebFingerService(actor_repo=repo, settings=_make_settings())

    with pytest.raises(ValueError, match="acct:"):
        await svc.resolve("https://built.test/users/alice")


@pytest.mark.asyncio
async def test_resolve_acct_without_at_raises() -> None:
    """resolve() raises ValueError for acct: URIs without @."""
    repo = AsyncMock()
    svc = WebFingerService(actor_repo=repo, settings=_make_settings())

    with pytest.raises(ValueError, match="username@domain"):
        await svc.resolve("acct:nodomain")


@pytest.mark.asyncio
async def test_resolve_wrong_domain_raises() -> None:
    """resolve() raises ValueError when the domain is not this instance."""
    repo = AsyncMock()
    svc = WebFingerService(actor_repo=repo, settings=_make_settings("built.test"))

    with pytest.raises(ValueError, match="not served by this instance"):
        await svc.resolve("acct:alice@other.example")


@pytest.mark.asyncio
async def test_resolve_unknown_user_raises() -> None:
    """resolve() raises ValueError when the actor does not exist locally."""
    repo = AsyncMock()
    repo.get_local_by_username.return_value = None
    svc = WebFingerService(actor_repo=repo, settings=_make_settings())

    with pytest.raises(ValueError, match="not found"):
        await svc.resolve("acct:nobody@built.test")


@pytest.mark.asyncio
async def test_resolve_happy_path_returns_webfinger_response() -> None:
    """resolve() returns a WebFingerResponse with links for a known local actor."""
    orm = _make_actor_orm("alice")
    repo = AsyncMock()
    repo.get_local_by_username.return_value = orm

    svc = WebFingerService(actor_repo=repo, settings=_make_settings())
    response = await svc.resolve("acct:alice@built.test")

    assert response.subject == "acct:alice@built.test"
    assert "https://built.test/users/alice" in response.aliases
    assert any(link.rel == "self" for link in response.links)
