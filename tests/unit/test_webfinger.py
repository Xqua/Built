"""Unit tests for WebFingerService."""

from datetime import UTC, datetime
from unittest.mock import AsyncMock, MagicMock

import pytest

from built.application.actors.webfinger import WebFingerService
from built.infrastructure.db.models import ActorORM


def _make_settings(domain: str = "built.test") -> MagicMock:
    cfg = MagicMock()
    cfg.instance_domain = domain
    cfg.base_url = f"https://{domain}"
    return cfg


def _make_orm_actor(username: str, domain: str = "built.test") -> ActorORM:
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
        public_key_pem="-----BEGIN PUBLIC KEY-----\nfake\n-----END PUBLIC KEY-----",
        private_key_pem=None,
        is_local=True,
        password_hash=None,
        avatar_url=None,
        created_at=now,
        updated_at=now,
    )


@pytest.mark.asyncio
async def test_valid_acct_uri_resolves_to_correct_webfinger_response() -> None:
    """acct:leo@built.test resolves to a WebFingerResponse with the correct subject."""
    domain = "built.test"
    username = "leo"
    orm = _make_orm_actor(username, domain)

    repo = AsyncMock()
    repo.get_local_by_username.return_value = orm

    svc = WebFingerService(actor_repo=repo, settings=_make_settings(domain))
    response = await svc.resolve(f"acct:{username}@{domain}")

    assert response.subject == f"acct:{username}@{domain}"
    assert f"https://{domain}/users/{username}" in response.aliases
    self_links = [lnk for lnk in response.links if lnk.rel == "self"]
    assert len(self_links) == 1
    assert self_links[0].href == f"https://{domain}/users/{username}"
    assert self_links[0].type == "application/activity+json"


@pytest.mark.asyncio
async def test_wrong_domain_raises_value_error() -> None:
    """acct:leo@other.example resolves with ValueError because domain does not match."""
    repo = AsyncMock()
    repo.get_local_by_username.return_value = None

    svc = WebFingerService(actor_repo=repo, settings=_make_settings("built.test"))
    with pytest.raises(ValueError, match="not served by this instance"):
        await svc.resolve("acct:leo@other.example")

    # The repo must not have been called — we short-circuit before the DB lookup.
    repo.get_local_by_username.assert_not_called()


@pytest.mark.asyncio
async def test_unknown_username_raises_value_error() -> None:
    """acct:ghost@built.test raises ValueError when the actor does not exist."""
    repo = AsyncMock()
    repo.get_local_by_username.return_value = None

    svc = WebFingerService(actor_repo=repo, settings=_make_settings("built.test"))
    with pytest.raises(ValueError, match="not found"):
        await svc.resolve("acct:ghost@built.test")
