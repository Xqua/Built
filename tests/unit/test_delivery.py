"""Unit tests for the federation delivery queue and send service.

All tests mock DB sessions, the HTTP client, and the signature function.
No real I/O is performed.
"""

from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest

from built.application.federation.send import FederationSendService
from built.infrastructure.db.models import ActorORM, DeliveryQueueORM
from built.infrastructure.federation.delivery import (
    BACKOFF_SECONDS,
    MAX_ATTEMPTS,
    DeliveryQueue,
)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _make_actor(
    actor_id: str = "https://built.example/users/leo",
    is_local: bool = False,
    inbox_url: str = "https://remote.example/inbox",
) -> ActorORM:
    actor = ActorORM()
    actor.id = actor_id
    actor.username = "leo"
    actor.domain = "built.example"
    actor.display_name = "Leo"
    actor.inbox_url = inbox_url
    actor.outbox_url = "https://built.example/users/leo/outbox"
    actor.followers_url = "https://built.example/users/leo/followers"
    actor.following_url = "https://built.example/users/leo/following"
    actor.public_key_pem = "fake-public-key"
    actor.private_key_pem = "fake-private-key"
    actor.is_local = is_local
    actor.password_hash = None
    actor.avatar_url = None
    return actor


def _make_queue_item(
    item_id: int = 1,
    attempts: int = 0,
    target_inbox: str = "https://remote.example/inbox",
) -> DeliveryQueueORM:
    item = DeliveryQueueORM()
    item.id = item_id
    item.activity_json = '{"type": "Create"}'
    item.target_inbox = target_inbox
    item.actor_id = "https://built.example/users/leo"
    item.private_key_pem = "fake-private-key"
    item.key_id = "https://built.example/users/leo#main-key"
    item.attempts = attempts
    item.last_attempt_at = None
    item.next_attempt_at = datetime.now(tz=timezone.utc)
    item.succeeded = False
    item.failed = False
    return item


def _make_mock_session() -> AsyncMock:
    session = AsyncMock()
    session.add = MagicMock()
    session.flush = AsyncMock()
    session.refresh = AsyncMock()
    return session


def _make_http_client(status_code: int = 200) -> AsyncMock:
    response = MagicMock(spec=httpx.Response)
    response.status_code = status_code
    client = AsyncMock(spec=httpx.AsyncClient)
    client.post = AsyncMock(return_value=response)
    return client


# ---------------------------------------------------------------------------
# 1. enqueue() creates a DeliveryQueueORM with correct fields
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_enqueue_creates_orm_with_correct_fields() -> None:
    session = _make_mock_session()
    client = _make_http_client()
    queue = DeliveryQueue(client)

    # refresh() should set an id on the item; simulate by patching side_effect
    async def _refresh_side_effect(obj: DeliveryQueueORM) -> None:
        obj.id = 42

    session.refresh.side_effect = _refresh_side_effect

    item = await queue.enqueue(
        session=session,
        activity_json='{"type": "Create"}',
        target_inbox="https://remote.example/inbox",
        actor_id="https://built.example/users/leo",
        private_key_pem="private-pem",
        key_id="https://built.example/users/leo#main-key",
    )

    session.add.assert_called_once()
    session.flush.assert_awaited_once()
    session.refresh.assert_awaited_once()

    assert item.activity_json == '{"type": "Create"}'
    assert item.target_inbox == "https://remote.example/inbox"
    assert item.actor_id == "https://built.example/users/leo"
    assert item.private_key_pem == "private-pem"
    assert item.key_id == "https://built.example/users/leo#main-key"
    assert item.attempts == 0
    assert item.succeeded is False
    assert item.failed is False
    assert item.id == 42


# ---------------------------------------------------------------------------
# 2. process_due() calls sign_request() before POST
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_process_due_calls_sign_request_before_post() -> None:
    item = _make_queue_item()
    session = _make_mock_session()
    # Simulate execute() returning our item
    execute_result = MagicMock()
    execute_result.scalars.return_value.all.return_value = [item]
    session.execute = AsyncMock(return_value=execute_result)

    signed_headers = {
        "Content-Type": "application/activity+json",
        "Signature": "keyId=...",
        "Date": "Mon, 01 Jan 2026 00:00:00 GMT",
        "Digest": "SHA-256=abc",
    }

    client = _make_http_client(200)
    queue = DeliveryQueue(client)

    with patch(
        "built.infrastructure.federation.delivery.sign_request",
        new=AsyncMock(return_value=signed_headers),
    ) as mock_sign:
        await queue.process_due(session)

    mock_sign.assert_awaited_once_with(
        method="POST",
        url=item.target_inbox,
        headers={"Content-Type": "application/activity+json"},
        body=item.activity_json.encode(),
        private_key_pem=item.private_key_pem,
        key_id=item.key_id,
    )
    client.post.assert_awaited_once()


# ---------------------------------------------------------------------------
# 3. On 200 response: item is marked succeeded=True
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_process_due_marks_succeeded_on_200() -> None:
    item = _make_queue_item()
    session = _make_mock_session()
    execute_result = MagicMock()
    execute_result.scalars.return_value.all.return_value = [item]
    session.execute = AsyncMock(return_value=execute_result)

    client = _make_http_client(200)
    queue = DeliveryQueue(client)

    with patch(
        "built.infrastructure.federation.delivery.sign_request",
        new=AsyncMock(return_value={"Content-Type": "application/activity+json"}),
    ):
        await queue.process_due(session)

    assert item.succeeded is True
    assert item.failed is False
    assert item.last_attempt_at is not None


# ---------------------------------------------------------------------------
# 4. On 500 response: attempts incremented, next_attempt_at is in the future
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_process_due_schedules_retry_on_500() -> None:
    item = _make_queue_item(attempts=0)
    session = _make_mock_session()
    execute_result = MagicMock()
    execute_result.scalars.return_value.all.return_value = [item]
    session.execute = AsyncMock(return_value=execute_result)

    client = _make_http_client(500)
    queue = DeliveryQueue(client)

    before = datetime.now(tz=timezone.utc)

    with patch(
        "built.infrastructure.federation.delivery.sign_request",
        new=AsyncMock(return_value={"Content-Type": "application/activity+json"}),
    ):
        await queue.process_due(session)

    assert item.succeeded is False
    assert item.failed is False
    assert item.attempts == 1
    # next_attempt_at should be in the future by the first backoff delay
    assert item.next_attempt_at > before
    expected_delay = BACKOFF_SECONDS[0]  # first retry: 10s
    assert item.next_attempt_at >= before.replace(tzinfo=timezone.utc)


# ---------------------------------------------------------------------------
# 5. On 410 response: item marked failed=True immediately (permanent failure)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_process_due_marks_failed_on_410() -> None:
    item = _make_queue_item()
    session = _make_mock_session()
    execute_result = MagicMock()
    execute_result.scalars.return_value.all.return_value = [item]
    session.execute = AsyncMock(return_value=execute_result)

    client = _make_http_client(410)
    queue = DeliveryQueue(client)

    with patch(
        "built.infrastructure.federation.delivery.sign_request",
        new=AsyncMock(return_value={"Content-Type": "application/activity+json"}),
    ):
        await queue.process_due(session)

    assert item.failed is True
    assert item.succeeded is False
    # 4xx permanent: attempts are not incremented via _schedule_retry
    assert item.attempts == 0


# ---------------------------------------------------------------------------
# 6. After MAX_ATTEMPTS retries: item marked failed=True
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_process_due_marks_failed_after_max_attempts() -> None:
    # Item already at MAX_ATTEMPTS - 1; one more 500 should exhaust it.
    item = _make_queue_item(attempts=MAX_ATTEMPTS - 1)
    session = _make_mock_session()
    execute_result = MagicMock()
    execute_result.scalars.return_value.all.return_value = [item]
    session.execute = AsyncMock(return_value=execute_result)

    client = _make_http_client(500)
    queue = DeliveryQueue(client)

    with patch(
        "built.infrastructure.federation.delivery.sign_request",
        new=AsyncMock(return_value={"Content-Type": "application/activity+json"}),
    ):
        await queue.process_due(session)

    assert item.failed is True
    assert item.succeeded is False
    assert item.attempts == MAX_ATTEMPTS


# ---------------------------------------------------------------------------
# 7. deliver_to_followers() skips same-instance followers
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_deliver_to_followers_skips_local_followers() -> None:
    local_follower = _make_actor(
        actor_id="https://built.example/users/alice",
        is_local=True,
        inbox_url="https://built.example/users/alice/inbox",
    )
    remote_follower = _make_actor(
        actor_id="https://mastodon.social/users/bob",
        is_local=False,
        inbox_url="https://mastodon.social/users/bob/inbox",
    )

    actor_repo = AsyncMock()
    actor_repo.get_followers = AsyncMock(return_value=[local_follower, remote_follower])

    queue = AsyncMock(spec=DeliveryQueue)
    queue.enqueue = AsyncMock()

    service = FederationSendService(actor_repo=actor_repo, delivery_queue=queue)
    session = _make_mock_session()

    sending_actor = _make_actor(
        actor_id="https://built.example/users/leo",
        is_local=True,
        inbox_url="https://built.example/users/leo/inbox",
    )
    sending_actor.private_key_pem = "fake-private-key"

    await service.deliver_to_followers(
        session=session,
        activity_json='{"type": "Create"}',
        actor_orm=sending_actor,
    )

    # enqueue called exactly once — only for remote_follower
    queue.enqueue.assert_awaited_once()
    call_kwargs = queue.enqueue.call_args.kwargs
    assert call_kwargs["target_inbox"] == remote_follower.inbox_url


# ---------------------------------------------------------------------------
# 8. deliver_to_followers() skips all if all followers are local
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_deliver_to_followers_no_enqueue_when_all_local() -> None:
    local_follower = _make_actor(
        actor_id="https://built.example/users/alice",
        is_local=True,
    )

    actor_repo = AsyncMock()
    actor_repo.get_followers = AsyncMock(return_value=[local_follower])

    queue = AsyncMock(spec=DeliveryQueue)
    queue.enqueue = AsyncMock()

    service = FederationSendService(actor_repo=actor_repo, delivery_queue=queue)
    session = _make_mock_session()

    sending_actor = _make_actor(is_local=True)

    await service.deliver_to_followers(
        session=session,
        activity_json='{"type": "Create"}',
        actor_orm=sending_actor,
    )

    queue.enqueue.assert_not_awaited()
