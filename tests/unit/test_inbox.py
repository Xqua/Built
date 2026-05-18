"""Unit tests for InboxProcessor and InboxHandlerService.

All I/O is mocked — no database, no network. Pre-generated test keypairs from
the signatures test module are reused.
"""

import json
from datetime import UTC, datetime, timedelta
from email.utils import format_datetime
from unittest.mock import AsyncMock, MagicMock

import pytest

from built.infrastructure.db.models import (
    ActorORM,
    BuildORM,
    FollowORM,
    InboxItemORM,
    ModelVersionORM,
)
from built.infrastructure.db.repositories.actors import ActorRepository
from built.infrastructure.db.repositories.inbox import InboxRepository
from built.infrastructure.db.repositories.models import ModelRepository
from built.infrastructure.federation.inbox import InboxProcessor
from built.infrastructure.federation.signatures import generate_rsa_keypair, sign_request

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

ACTOR_URI = "https://remote.example/users/bob"
KEY_ID = f"{ACTOR_URI}#main-key"
LOCAL_INBOX = "https://built.local/users/alice/inbox"
ACTIVITY_ID = "https://remote.example/activities/abc123"


def _fresh_date() -> str:
    return format_datetime(datetime.now(tz=UTC), usegmt=True)


def _stale_date() -> str:
    old = datetime.now(tz=UTC) - timedelta(seconds=400)
    return format_datetime(old, usegmt=True)


def _make_follow_body(activity_id: str = ACTIVITY_ID) -> bytes:
    return json.dumps(
        {
            "id": activity_id,
            "type": "Follow",
            "actor": ACTOR_URI,
            "object": "https://built.local/users/alice",
        }
    ).encode()


def _make_base_headers(host: str = "built.local") -> dict[str, str]:
    return {
        "Host": host,
        "Content-Type": "application/activity+json",
        "Date": _fresh_date(),
    }


async def _make_signed_headers(
    private_pem: str,
    body: bytes,
    key_id: str = KEY_ID,
    date_str: str | None = None,
) -> dict[str, str]:
    headers = _make_base_headers()
    if date_str:
        headers["Date"] = date_str
    return await sign_request(
        method="POST",
        url=LOCAL_INBOX,
        headers=headers,
        body=body,
        private_key_pem=private_pem,
        key_id=key_id,
    )


def _make_processor(
    inbox_repo: InboxRepository,
    actor_repo: ActorRepository | None = None,
    model_repo: ModelRepository | None = None,
    http_client=None,
    key_cache: dict | None = None,
) -> InboxProcessor:
    if actor_repo is None:
        actor_repo = MagicMock(spec=ActorRepository)
    if model_repo is None:
        model_repo = MagicMock(spec=ModelRepository)
    if http_client is None:
        http_client = AsyncMock()
    if key_cache is None:
        key_cache = {}
    return InboxProcessor(
        actor_repo=actor_repo,
        model_repo=model_repo,
        inbox_repo=inbox_repo,
        http_client=http_client,
        key_cache=key_cache,
    )


# ---------------------------------------------------------------------------
# 1. Duplicate activity_id returns (200, "already processed")
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_duplicate_activity_id_returns_200_without_verifying() -> None:
    """Second delivery of the same activity_id returns 200, no sig verification."""
    inbox_repo = MagicMock(spec=InboxRepository)
    inbox_repo.get_by_activity_id = AsyncMock(
        return_value=InboxItemORM(
            activity_id=ACTIVITY_ID,
            actor_id=ACTOR_URI,
            activity_type="Follow",
            raw_json="{}",
            processed=True,
        )
    )

    processor = _make_processor(inbox_repo)
    session = AsyncMock()
    body = _make_follow_body()
    # No valid Signature header — if sig verification ran, this would be 401.
    headers = {
        "Host": "built.local",
        "Date": _fresh_date(),
        "Content-Type": "application/activity+json",
    }

    status, msg = await processor.process(session, "POST", "/users/alice/inbox", headers, body)

    assert status == 200
    assert msg == "already processed"
    # Signature should not be fetched.
    processor._http_client.get.assert_not_called()  # type: ignore[attr-defined]


# ---------------------------------------------------------------------------
# 2. Valid Follow activity with correct signature returns (202, "accepted")
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_valid_follow_returns_202() -> None:
    private_pem, public_pem = generate_rsa_keypair()
    body = _make_follow_body()
    signed_headers = await _make_signed_headers(private_pem, body)

    inbox_repo = MagicMock(spec=InboxRepository)
    inbox_repo.get_by_activity_id = AsyncMock(return_value=None)
    inbox_repo.create = AsyncMock(return_value=None)
    inbox_repo.mark_processed = AsyncMock(return_value=None)

    actor_repo = MagicMock(spec=ActorRepository)
    actor_repo.get_by_id = AsyncMock(return_value=None)
    actor_repo.create = AsyncMock(return_value=None)
    actor_repo.is_following = AsyncMock(return_value=False)
    actor_repo.add_follow = AsyncMock(return_value=None)

    # http_client.get will be called by fetch_public_key to retrieve the actor doc.
    http_client = AsyncMock()
    actor_doc_response = MagicMock()
    actor_doc_response.raise_for_status = MagicMock()
    actor_doc_response.json = MagicMock(
        return_value={
            "id": ACTOR_URI,
            "publicKey": {"id": KEY_ID, "publicKeyPem": public_pem},
        }
    )
    http_client.get = AsyncMock(return_value=actor_doc_response)

    processor = _make_processor(inbox_repo, actor_repo=actor_repo, http_client=http_client)
    session = AsyncMock()

    status, msg = await processor.process(
        session, "POST", "/users/alice/inbox", signed_headers, body
    )

    assert status == 202
    assert msg == "accepted"
    inbox_repo.create.assert_called_once()
    inbox_repo.mark_processed.assert_called_once_with(ACTIVITY_ID)


# ---------------------------------------------------------------------------
# 3. Invalid signature returns (401, "signature invalid")
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_invalid_signature_returns_401() -> None:
    private_pem, public_pem = generate_rsa_keypair()
    _, wrong_public_pem = generate_rsa_keypair()
    body = _make_follow_body()
    signed_headers = await _make_signed_headers(private_pem, body)

    inbox_repo = MagicMock(spec=InboxRepository)
    inbox_repo.get_by_activity_id = AsyncMock(return_value=None)

    http_client = AsyncMock()
    actor_doc_response = MagicMock()
    actor_doc_response.raise_for_status = MagicMock()
    actor_doc_response.json = MagicMock(
        return_value={
            "id": ACTOR_URI,
            "publicKey": {"id": KEY_ID, "publicKeyPem": wrong_public_pem},
        }
    )
    http_client.get = AsyncMock(return_value=actor_doc_response)

    processor = _make_processor(inbox_repo, http_client=http_client)
    session = AsyncMock()

    status, msg = await processor.process(
        session, "POST", "/users/alice/inbox", signed_headers, body
    )

    assert status == 401
    assert msg == "signature invalid"
    # No inbox item should be stored.
    inbox_repo.create.assert_not_called()  # type: ignore[attr-defined]


# ---------------------------------------------------------------------------
# 4. Malformed JSON returns (422, "malformed")
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_malformed_json_returns_422() -> None:
    inbox_repo = MagicMock(spec=InboxRepository)
    processor = _make_processor(inbox_repo)
    session = AsyncMock()

    status, msg = await processor.process(
        session,
        "POST",
        "/users/alice/inbox",
        {"Host": "built.local", "Date": _fresh_date()},
        b"not json {{{",
    )

    assert status == 422
    assert msg == "malformed"


# ---------------------------------------------------------------------------
# 5. Stale Date header returns (401, "signature invalid")
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_stale_date_header_returns_401() -> None:
    """Date header >5 min old is rejected before sig verification."""
    private_pem, _ = generate_rsa_keypair()
    body = _make_follow_body()
    signed_headers = await _make_signed_headers(private_pem, body, date_str=_stale_date())

    inbox_repo = MagicMock(spec=InboxRepository)
    inbox_repo.get_by_activity_id = AsyncMock(return_value=None)

    processor = _make_processor(inbox_repo)
    session = AsyncMock()

    status, msg = await processor.process(
        session, "POST", "/users/alice/inbox", signed_headers, body
    )

    assert status == 401
    assert msg == "signature invalid"
    # No public key fetch should occur — date check is earlier.
    processor._http_client.get.assert_not_called()  # type: ignore[attr-defined]


# ---------------------------------------------------------------------------
# 6. _handle_follow creates FollowORM and logs Accept enqueue
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_handle_follow_creates_follow_orm() -> None:
    actor_repo = MagicMock(spec=ActorRepository)
    actor_repo.get_by_id = AsyncMock(return_value=None)
    actor_repo.create = AsyncMock(
        return_value=ActorORM(
            id=ACTOR_URI,
            username="bob",
            domain="remote.example",
            display_name="bob",
            inbox_url=f"{ACTOR_URI}/inbox",
            outbox_url=f"{ACTOR_URI}/outbox",
            followers_url=f"{ACTOR_URI}/followers",
            following_url=f"{ACTOR_URI}/following",
            public_key_pem="",
            is_local=False,
        )
    )
    actor_repo.is_following = AsyncMock(return_value=False)
    captured_follows: list[FollowORM] = []

    async def _add_follow(follow: FollowORM) -> FollowORM:
        captured_follows.append(follow)
        return follow

    actor_repo.add_follow = _add_follow

    inbox_repo = MagicMock(spec=InboxRepository)
    processor = _make_processor(inbox_repo, actor_repo=actor_repo)
    session = AsyncMock()

    activity = {
        "id": ACTIVITY_ID,
        "type": "Follow",
        "actor": ACTOR_URI,
        "object": "https://built.local/users/alice",
    }

    await processor._handle_follow(session, activity)

    assert len(captured_follows) == 1
    follow = captured_follows[0]
    assert follow.follower_id == ACTOR_URI
    assert follow.following_id == "https://built.local/users/alice"
    assert follow.activity_id == ACTIVITY_ID


@pytest.mark.asyncio
async def test_handle_follow_does_not_duplicate_existing_follow() -> None:
    actor_repo = MagicMock(spec=ActorRepository)
    actor_repo.get_by_id = AsyncMock(
        return_value=ActorORM(
            id=ACTOR_URI,
            username="bob",
            domain="remote.example",
            display_name="bob",
            inbox_url=f"{ACTOR_URI}/inbox",
            outbox_url=f"{ACTOR_URI}/outbox",
            followers_url=f"{ACTOR_URI}/followers",
            following_url=f"{ACTOR_URI}/following",
            public_key_pem="",
            is_local=False,
        )
    )
    actor_repo.is_following = AsyncMock(return_value=True)
    actor_repo.add_follow = AsyncMock()

    inbox_repo = MagicMock(spec=InboxRepository)
    processor = _make_processor(inbox_repo, actor_repo=actor_repo)
    session = AsyncMock()

    await processor._handle_follow(
        session,
        {
            "id": ACTIVITY_ID,
            "type": "Follow",
            "actor": ACTOR_URI,
            "object": "https://built.local/users/alice",
        },
    )

    actor_repo.add_follow.assert_not_called()


# ---------------------------------------------------------------------------
# 7. _handle_built creates BuildORM for locally-owned model
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_handle_built_creates_build_orm_for_local_model() -> None:
    MODEL_VERSION_URI = "https://built.local/users/alice/bracket/v/1"

    actor_repo = MagicMock(spec=ActorRepository)
    actor_repo.get_by_id = AsyncMock(return_value=None)
    actor_repo.create = AsyncMock(
        return_value=ActorORM(
            id=ACTOR_URI,
            username="bob",
            domain="remote.example",
            display_name="bob",
            inbox_url=f"{ACTOR_URI}/inbox",
            outbox_url=f"{ACTOR_URI}/outbox",
            followers_url=f"{ACTOR_URI}/followers",
            following_url=f"{ACTOR_URI}/following",
            public_key_pem="",
            is_local=False,
        )
    )

    captured_builds: list[BuildORM] = []

    async def _add_build(build: BuildORM) -> BuildORM:
        captured_builds.append(build)
        return build

    model_repo = MagicMock(spec=ModelRepository)
    model_repo.add_build = _add_build

    inbox_repo = MagicMock(spec=InboxRepository)

    # Simulate session.execute returning a matching ModelVersionORM.
    version_orm = MagicMock(spec=ModelVersionORM)
    version_orm.id = MODEL_VERSION_URI

    mock_result = MagicMock()
    mock_result.scalar_one_or_none = MagicMock(return_value=version_orm)

    session = AsyncMock()
    session.execute = AsyncMock(return_value=mock_result)

    processor = _make_processor(inbox_repo, actor_repo=actor_repo, model_repo=model_repo)

    activity = {
        "id": ACTIVITY_ID,
        "type": "Built",
        "actor": ACTOR_URI,
        "object": MODEL_VERSION_URI,
    }

    await processor._handle_built(session, activity)

    assert len(captured_builds) == 1
    build = captured_builds[0]
    assert build.id == ACTIVITY_ID
    assert build.builder_id == ACTOR_URI
    assert build.model_version_id == MODEL_VERSION_URI


@pytest.mark.asyncio
async def test_handle_built_skips_unknown_model_version() -> None:
    """If the model version is not local, BuildORM is not created."""
    model_repo = MagicMock(spec=ModelRepository)
    model_repo.add_build = AsyncMock()

    inbox_repo = MagicMock(spec=InboxRepository)

    mock_result = MagicMock()
    mock_result.scalar_one_or_none = MagicMock(return_value=None)

    session = AsyncMock()
    session.execute = AsyncMock(return_value=mock_result)

    processor = _make_processor(inbox_repo, model_repo=model_repo)

    await processor._handle_built(
        session,
        {
            "id": ACTIVITY_ID,
            "type": "Built",
            "actor": ACTOR_URI,
            "object": "https://other.example/users/carol/thing/v/5",
        },
    )

    model_repo.add_build.assert_not_called()
