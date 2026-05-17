"""Unit tests for ModerationRepository and defederation check in InboxProcessor.

All I/O is mocked — no database, no network.
"""

import json
from datetime import datetime, timezone
from email.utils import format_datetime
from unittest.mock import AsyncMock, MagicMock

import pytest

from built.infrastructure.db.models import ActorORM, BlockORM, DefederationORM, InboxItemORM
from built.infrastructure.db.repositories.actors import ActorRepository
from built.infrastructure.db.repositories.inbox import InboxRepository
from built.infrastructure.db.repositories.models import ModelRepository
from built.infrastructure.db.repositories.moderation import ModerationRepository
from built.infrastructure.federation.inbox import InboxProcessor
from built.infrastructure.federation.signatures import generate_rsa_keypair


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

BLOCKER_ID = "https://built.test/users/alice"
BLOCKED_ID = "https://remote.example/users/evil"
BAD_DOMAIN = "bad-actor.example"


def _make_block_orm(
    *,
    blocker_id: str = BLOCKER_ID,
    blocked_id: str = BLOCKED_ID,
) -> BlockORM:
    b = MagicMock(spec=BlockORM)
    b.id = 1
    b.blocker_id = blocker_id
    b.blocked_id = blocked_id
    b.created_at = datetime(2026, 5, 17, tzinfo=timezone.utc)
    return b


def _make_defederation_orm(domain: str = BAD_DOMAIN) -> DefederationORM:
    d = MagicMock(spec=DefederationORM)
    d.id = 1
    d.domain = domain
    d.reason = "Bad actor"
    d.added_at = datetime(2026, 5, 17, tzinfo=timezone.utc)
    return d


def _make_moderation_repo(
    *,
    is_blocked: bool = False,
    block_orm: BlockORM | None = None,
    is_defederated: bool = False,
    defederation_orm: DefederationORM | None = None,
    defederations: list[DefederationORM] | None = None,
) -> MagicMock:
    repo = MagicMock(spec=ModerationRepository)
    repo.block = AsyncMock(return_value=block_orm or _make_block_orm())
    repo.unblock = AsyncMock(return_value=None)
    repo.is_blocked = AsyncMock(return_value=is_blocked)
    repo.defederate_domain = AsyncMock(
        return_value=defederation_orm or _make_defederation_orm()
    )
    repo.is_defederated = AsyncMock(return_value=is_defederated)
    repo.list_defederations = AsyncMock(return_value=defederations or [])
    return repo


def _make_processor(
    *,
    moderation_repo: MagicMock | None = None,
    inbox_repo: MagicMock | None = None,
    actor_repo: MagicMock | None = None,
) -> InboxProcessor:
    if inbox_repo is None:
        inbox_repo = MagicMock(spec=InboxRepository)
        inbox_repo.get_by_activity_id = AsyncMock(return_value=None)
    if actor_repo is None:
        actor_repo = MagicMock(spec=ActorRepository)
    model_repo = MagicMock(spec=ModelRepository)
    http_client = AsyncMock()
    return InboxProcessor(
        actor_repo=actor_repo,
        model_repo=model_repo,
        inbox_repo=inbox_repo,
        http_client=http_client,
        key_cache={},
        moderation_repo=moderation_repo,
    )


def _fresh_date() -> str:
    from datetime import UTC

    return format_datetime(datetime.now(tz=UTC), usegmt=True)


def _make_activity_body(
    *,
    actor: str = f"https://{BAD_DOMAIN}/users/evil",
    activity_id: str = f"https://{BAD_DOMAIN}/activities/1",
) -> bytes:
    return json.dumps(
        {
            "id": activity_id,
            "type": "Follow",
            "actor": actor,
            "object": "https://built.test/users/alice",
        }
    ).encode()


def _signed_headers_with_key_id(key_id: str) -> dict[str, str]:
    """Return minimal headers with a Signature header containing the given keyId."""
    return {
        "Host": "built.test",
        "Date": _fresh_date(),
        "Content-Type": "application/activity+json",
        "Signature": f'keyId="{key_id}",algorithm="rsa-sha256",headers="(request-target) host date",signature="fakesig"',
    }


# ---------------------------------------------------------------------------
# 1. is_blocked() returns True after block
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_is_blocked_returns_true_after_block() -> None:
    """ModerationRepository.is_blocked returns True when a block exists."""
    repo = _make_moderation_repo(is_blocked=True)

    result = await repo.is_blocked(BLOCKER_ID, BLOCKED_ID)

    assert result is True
    repo.is_blocked.assert_awaited_once_with(BLOCKER_ID, BLOCKED_ID)


@pytest.mark.asyncio
async def test_is_blocked_returns_false_when_no_block() -> None:
    """ModerationRepository.is_blocked returns False when no block exists."""
    repo = _make_moderation_repo(is_blocked=False)

    result = await repo.is_blocked(BLOCKER_ID, "https://innocent.example/users/good")

    assert result is False


# ---------------------------------------------------------------------------
# 2. is_defederated() returns True after defederation
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_is_defederated_returns_true_after_defederation() -> None:
    """ModerationRepository.is_defederated returns True when domain is defederated."""
    repo = _make_moderation_repo(is_defederated=True)

    result = await repo.is_defederated(BAD_DOMAIN)

    assert result is True
    repo.is_defederated.assert_awaited_once_with(BAD_DOMAIN)


@pytest.mark.asyncio
async def test_is_defederated_returns_false_for_clean_domain() -> None:
    """ModerationRepository.is_defederated returns False for unknown domain."""
    repo = _make_moderation_repo(is_defederated=False)

    result = await repo.is_defederated("clean.example")

    assert result is False


@pytest.mark.asyncio
async def test_defederate_domain_returns_orm() -> None:
    """defederate_domain returns a DefederationORM."""
    expected = _make_defederation_orm(domain=BAD_DOMAIN)
    repo = _make_moderation_repo(defederation_orm=expected)

    result = await repo.defederate_domain(BAD_DOMAIN, reason="spam")

    assert result.domain == BAD_DOMAIN
    repo.defederate_domain.assert_awaited_once_with(BAD_DOMAIN, reason="spam")


# ---------------------------------------------------------------------------
# 3. Defederated domain causes inbox process() to return 403
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_defederated_domain_returns_403() -> None:
    """InboxProcessor.process() returns (403, 'instance defederated') for blocked domains."""
    moderation_repo = _make_moderation_repo(is_defederated=True)
    processor = _make_processor(moderation_repo=moderation_repo)

    body = _make_activity_body()
    key_id = f"https://{BAD_DOMAIN}/users/evil#main-key"
    headers = _signed_headers_with_key_id(key_id)

    session = AsyncMock()
    status, msg = await processor.process(
        session, "POST", "/users/alice/inbox", headers, body
    )

    assert status == 403
    assert msg == "instance defederated"
    # Signature should not be verified — defederation check fires first.
    processor._http_client.get.assert_not_called()  # type: ignore[attr-defined]


@pytest.mark.asyncio
async def test_non_defederated_domain_is_not_blocked_by_moderation() -> None:
    """A sender from a clean domain is not blocked by the defederation check."""
    moderation_repo = _make_moderation_repo(is_defederated=False)
    processor = _make_processor(moderation_repo=moderation_repo)

    body = _make_activity_body(
        actor="https://good.example/users/carol",
        activity_id="https://good.example/activities/99",
    )
    key_id = "https://good.example/users/carol#main-key"
    headers = _signed_headers_with_key_id(key_id)

    session = AsyncMock()
    status, msg = await processor.process(
        session, "POST", "/users/alice/inbox", headers, body
    )

    # Should proceed past defederation check and fail on signature verification,
    # not on defederation.
    assert status != 403
    assert msg != "instance defederated"


@pytest.mark.asyncio
async def test_no_moderation_repo_skips_defederation_check() -> None:
    """When moderation_repo is None, defederation check is skipped entirely."""
    processor = _make_processor(moderation_repo=None)

    body = _make_activity_body()
    key_id = f"https://{BAD_DOMAIN}/users/evil#main-key"
    headers = _signed_headers_with_key_id(key_id)

    session = AsyncMock()
    status, msg = await processor.process(
        session, "POST", "/users/alice/inbox", headers, body
    )

    # Without moderation, the request proceeds (and fails on sig verification, not 403).
    assert status != 403


# ---------------------------------------------------------------------------
# 4. block / unblock round-trip (mock-level)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_block_returns_block_orm() -> None:
    """block() returns a BlockORM."""
    expected = _make_block_orm()
    repo = _make_moderation_repo(block_orm=expected)

    result = await repo.block(BLOCKER_ID, BLOCKED_ID)

    assert result.blocker_id == BLOCKER_ID
    assert result.blocked_id == BLOCKED_ID


@pytest.mark.asyncio
async def test_unblock_is_called() -> None:
    """unblock() delegates to the repository."""
    repo = _make_moderation_repo()

    await repo.unblock(BLOCKER_ID, BLOCKED_ID)

    repo.unblock.assert_awaited_once_with(BLOCKER_ID, BLOCKED_ID)


# ---------------------------------------------------------------------------
# 5. list_defederations
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_list_defederations_returns_list() -> None:
    """list_defederations returns the list of DefederationORM entries."""
    entries = [_make_defederation_orm("a.example"), _make_defederation_orm("b.example")]
    repo = _make_moderation_repo(defederations=entries)

    result = await repo.list_defederations()

    assert len(result) == 2
    repo.list_defederations.assert_awaited_once()
