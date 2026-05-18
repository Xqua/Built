"""Additional unit tests for FederationSendService — covers missing branches."""

from datetime import UTC, datetime
from unittest.mock import AsyncMock, MagicMock

import pytest

from built.application.federation.send import FederationSendService
from built.infrastructure.db.models import ActorORM


def _make_actor_orm(
    *,
    username: str,
    domain: str = "built.test",
    is_local: bool = False,
    private_key_pem: str | None = "-----BEGIN PRIVATE KEY-----\nfake\n-----END PRIVATE KEY-----",
) -> ActorORM:
    actor_id = f"https://{domain}/users/{username}"
    now = datetime(2026, 5, 17, 12, 0, 0, tzinfo=UTC)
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
        private_key_pem=private_key_pem,
        is_local=is_local,
        password_hash=None,
        avatar_url=None,
        created_at=now,
        updated_at=now,
    )


def _make_service(
    repo: AsyncMock | None = None,
    queue: AsyncMock | None = None,
) -> FederationSendService:
    if repo is None:
        repo = AsyncMock()
    if queue is None:
        queue = AsyncMock()
    return FederationSendService(actor_repo=repo, delivery_queue=queue)


@pytest.mark.asyncio
async def test_deliver_to_followers_skips_local_followers() -> None:
    """deliver_to_followers does not enqueue delivery to local followers."""
    local_follower = _make_actor_orm(username="bob", domain="built.test", is_local=True)
    remote_follower = _make_actor_orm(username="carol", domain="remote.example", is_local=False)

    repo = AsyncMock()
    repo.get_followers.return_value = [local_follower, remote_follower]

    queue = AsyncMock()
    svc = _make_service(repo=repo, queue=queue)

    actor_orm = _make_actor_orm(username="alice", is_local=True)

    await svc.deliver_to_followers(
        session=MagicMock(),
        activity_json='{"type":"Create"}',
        actor_orm=actor_orm,
    )

    # Only the remote follower should trigger an enqueue call.
    assert queue.enqueue.await_count == 1
    call_kwargs = queue.enqueue.call_args.kwargs
    assert "remote.example" in call_kwargs["target_inbox"]


@pytest.mark.asyncio
async def test_deliver_to_followers_all_local_no_enqueue() -> None:
    """deliver_to_followers with only local followers makes no enqueue calls."""
    local1 = _make_actor_orm(username="bob", is_local=True)
    local2 = _make_actor_orm(username="carol", is_local=True)

    repo = AsyncMock()
    repo.get_followers.return_value = [local1, local2]

    queue = AsyncMock()
    svc = _make_service(repo=repo, queue=queue)

    actor_orm = _make_actor_orm(username="alice", is_local=True)

    await svc.deliver_to_followers(
        session=MagicMock(),
        activity_json='{"type":"Create"}',
        actor_orm=actor_orm,
    )

    queue.enqueue.assert_not_called()


@pytest.mark.asyncio
async def test_enqueue_for_actor_without_private_key_raises() -> None:
    """_enqueue_for_actor raises ValueError when the actor has no private key."""
    actor_no_key = _make_actor_orm(username="remote", is_local=False, private_key_pem=None)

    repo = AsyncMock()
    repo.get_followers.return_value = [actor_no_key]

    queue = AsyncMock()
    svc = _make_service(repo=repo, queue=queue)

    # actor_orm is the sender — it must have a key; here the follower is used as sender
    # to exercise the no-private-key path in deliver_to_inbox.
    with pytest.raises(ValueError, match="no private key"):
        await svc.deliver_to_inbox(
            session=MagicMock(),
            activity_json='{"type":"Create"}',
            target_inbox="https://remote.example/inbox",
            actor_orm=actor_no_key,
        )


@pytest.mark.asyncio
async def test_deliver_to_inbox_enqueues_single_delivery() -> None:
    """deliver_to_inbox enqueues exactly one delivery to the specified inbox."""
    actor_orm = _make_actor_orm(username="alice", is_local=True)
    queue = AsyncMock()
    svc = _make_service(queue=queue)

    await svc.deliver_to_inbox(
        session=MagicMock(),
        activity_json='{"type":"Follow"}',
        target_inbox="https://remote.example/users/bob/inbox",
        actor_orm=actor_orm,
    )

    queue.enqueue.assert_awaited_once()
    kw = queue.enqueue.call_args.kwargs
    assert kw["target_inbox"] == "https://remote.example/users/bob/inbox"
    assert kw["key_id"].endswith("#main-key")
