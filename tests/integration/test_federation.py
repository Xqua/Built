"""Integration tests — HTTP Signatures and delivery queue against real Postgres.

Covers:
- RSA keypair generation
- sign_request / verify_request round-trip with real cryptography
- Signature verification correctly rejects a tampered body
- Signature verification correctly rejects an unknown public key
- validate_date_header with current timestamp (pass) and stale timestamp (fail)
- DeliveryQueueORM persisted to Postgres and retrieved
- InboxItemORM created and marked processed via InboxRepository

All database operations run against the real testcontainers Postgres instance.
No mocks are used for the services under test.
"""

import json
import uuid

import pytest

from built.infrastructure.db.models import ActorORM, DeliveryQueueORM, InboxItemORM
from built.infrastructure.db.repositories.actors import ActorRepository
from built.infrastructure.db.repositories.inbox import InboxRepository
from built.infrastructure.federation.signatures import (
    generate_rsa_keypair,
    sign_request,
    validate_date_header,
    verify_request,
)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _make_actor(username: str, public_key_pem: str, private_key_pem: str) -> ActorORM:
    base = f"http://built.test/users/{username}"
    return ActorORM(
        id=base,
        username=username,
        domain="built.test",
        display_name=username.capitalize(),
        bio=None,
        inbox_url=f"{base}/inbox",
        outbox_url=f"{base}/outbox",
        followers_url=f"{base}/followers",
        following_url=f"{base}/following",
        public_key_pem=public_key_pem,
        private_key_pem=private_key_pem,
        is_local=True,
        password_hash=None,
        avatar_url=None,
    )


# ---------------------------------------------------------------------------
# HTTP Signatures — pure crypto round-trips (no DB needed)
# ---------------------------------------------------------------------------


@pytest.mark.integration
async def test_signature_sign_verify_roundtrip():
    """sign_request produces a Signature header that verify_request accepts."""
    private_pem, public_pem = generate_rsa_keypair()
    body = b'{"type":"Follow","id":"https://built.test/activities/follow-001"}'

    signed_headers = await sign_request(
        method="POST",
        url="http://built.test/users/bob/inbox",
        headers={"Host": "built.test"},
        body=body,
        private_key_pem=private_pem,
        key_id="https://built.test/users/alice#main-key",
    )

    valid = await verify_request(
        method="POST",
        path="/users/bob/inbox",
        headers=signed_headers,
        body=body,
        public_key_pem=public_pem,
    )
    assert valid is True


@pytest.mark.integration
async def test_signature_verify_rejects_tampered_body():
    """verify_request returns False when the body has been modified after signing."""
    private_pem, public_pem = generate_rsa_keypair()
    original_body = b'{"type":"Follow","id":"https://built.test/activities/follow-002"}'
    tampered_body = b'{"type":"Follow","id":"https://built.test/activities/follow-EVIL"}'

    signed_headers = await sign_request(
        method="POST",
        url="http://built.test/users/bob/inbox",
        headers={"Host": "built.test"},
        body=original_body,
        private_key_pem=private_pem,
        key_id="https://built.test/users/alice#main-key",
    )

    valid = await verify_request(
        method="POST",
        path="/users/bob/inbox",
        headers=signed_headers,
        body=tampered_body,  # different from the signed body
        public_key_pem=public_pem,
    )
    assert valid is False


@pytest.mark.integration
async def test_signature_verify_rejects_wrong_public_key():
    """verify_request returns False when verified against a different public key."""
    private_pem, _public_pem = generate_rsa_keypair()
    _, other_public_pem = generate_rsa_keypair()  # different keypair

    body = b'{"type":"Like"}'
    signed_headers = await sign_request(
        method="POST",
        url="http://built.test/users/bob/inbox",
        headers={"Host": "built.test"},
        body=body,
        private_key_pem=private_pem,
        key_id="https://built.test/users/alice#main-key",
    )

    valid = await verify_request(
        method="POST",
        path="/users/bob/inbox",
        headers=signed_headers,
        body=body,
        public_key_pem=other_public_pem,  # wrong key
    )
    assert valid is False


@pytest.mark.integration
async def test_signature_verify_returns_false_without_signature_header():
    """verify_request returns False when no Signature header is present."""
    _, public_pem = generate_rsa_keypair()
    valid = await verify_request(
        method="POST",
        path="/users/bob/inbox",
        headers={"Host": "built.test", "Date": "Mon, 01 Jan 2026 00:00:00 GMT"},
        body=b"{}",
        public_key_pem=public_pem,
    )
    assert valid is False


@pytest.mark.integration
async def test_validate_date_header_accepts_current_time():
    """validate_date_header returns True for a Date header within 5 minutes."""
    from datetime import UTC, datetime
    from email.utils import format_datetime

    now_str = format_datetime(datetime.now(tz=UTC), usegmt=True)
    assert validate_date_header(now_str) is True


@pytest.mark.integration
async def test_validate_date_header_rejects_stale_timestamp():
    """validate_date_header returns False for a Date header more than 5 minutes old."""
    # RFC 2822 date from 2020 — clearly stale.
    assert validate_date_header("Mon, 01 Jan 2020 00:00:00 GMT") is False


@pytest.mark.integration
async def test_validate_date_header_rejects_malformed():
    """validate_date_header returns False for unparseable date strings."""
    assert validate_date_header("not-a-date") is False
    assert validate_date_header("") is False


# ---------------------------------------------------------------------------
# Delivery queue — Postgres persistence
# ---------------------------------------------------------------------------


@pytest.mark.integration
async def test_delivery_queue_persists_and_retrieves(db_session, settings_obj):
    """A DeliveryQueueORM row inserted directly is retrievable via a raw query."""
    from sqlalchemy import select

    private_pem, public_pem = generate_rsa_keypair()

    # Insert a sender actor to satisfy the actor_id column (no FK on delivery_queue,
    # but we include it for realistic data).
    actor_repo = ActorRepository(db_session)
    actor_username = f"sender-{uuid.uuid4().hex[:8]}"
    actor = _make_actor(actor_username, public_key_pem=public_pem, private_key_pem=private_pem)
    await actor_repo.create(actor)

    activity = {
        "@context": "https://www.w3.org/ns/activitystreams",
        "type": "Follow",
        "id": f"https://built.test/activities/{uuid.uuid4()}",
        "actor": actor.id,
        "object": "https://remote.example/users/remote-bob",
    }

    queue_row = DeliveryQueueORM(
        activity_json=json.dumps(activity),
        target_inbox="https://remote.example/users/remote-bob/inbox",
        actor_id=actor.id,
        private_key_pem=private_pem,
        key_id=f"{actor.id}#main-key",
    )
    db_session.add(queue_row)
    await db_session.flush()
    await db_session.refresh(queue_row)

    assert queue_row.id is not None
    assert queue_row.succeeded is False
    assert queue_row.failed is False
    assert queue_row.attempts == 0

    # Retrieve the row by PK.
    result = await db_session.execute(
        select(DeliveryQueueORM).where(DeliveryQueueORM.id == queue_row.id)
    )
    fetched = result.scalar_one_or_none()
    assert fetched is not None
    parsed = json.loads(fetched.activity_json)
    assert parsed["type"] == "Follow"
    assert fetched.target_inbox == "https://remote.example/users/remote-bob/inbox"


# ---------------------------------------------------------------------------
# Inbox repository
# ---------------------------------------------------------------------------


@pytest.mark.integration
async def test_inbox_item_create_and_retrieve(db_session, settings_obj):
    """InboxRepository can create an InboxItemORM and retrieve it by activity_id."""
    inbox_repo = InboxRepository(db_session)

    activity_id = f"https://remote.example/activities/{uuid.uuid4()}"
    item = InboxItemORM(
        activity_id=activity_id,
        actor_id="https://remote.example/users/somebody",
        activity_type="Follow",
        raw_json=json.dumps({"id": activity_id, "type": "Follow"}),
        processed=False,
    )
    saved = await inbox_repo.create(item)
    assert saved.activity_id == activity_id

    fetched = await inbox_repo.get_by_activity_id(activity_id)
    assert fetched is not None
    assert fetched.activity_type == "Follow"
    assert fetched.processed is False


@pytest.mark.integration
async def test_inbox_item_mark_processed(db_session, settings_obj):
    """mark_processed flips the processed flag on an existing inbox item."""
    inbox_repo = InboxRepository(db_session)

    activity_id = f"https://remote.example/activities/{uuid.uuid4()}"
    item = InboxItemORM(
        activity_id=activity_id,
        actor_id="https://remote.example/users/somebody",
        activity_type="Create",
        raw_json=json.dumps({"id": activity_id, "type": "Create"}),
        processed=False,
    )
    await inbox_repo.create(item)
    await inbox_repo.mark_processed(activity_id)

    fetched = await inbox_repo.get_by_activity_id(activity_id)
    assert fetched is not None
    assert fetched.processed is True


@pytest.mark.integration
async def test_inbox_item_returns_none_for_unknown_id(db_session, settings_obj):
    """get_by_activity_id returns None for an activity_id that does not exist."""
    inbox_repo = InboxRepository(db_session)
    result = await inbox_repo.get_by_activity_id(
        "https://remote.example/activities/does-not-exist"
    )
    assert result is None


@pytest.mark.integration
async def test_inbox_idempotency_duplicate_activity_id_raises(db_session, settings_obj):
    """Inserting two InboxItemORM rows with the same activity_id raises IntegrityError."""
    from sqlalchemy.exc import IntegrityError

    inbox_repo = InboxRepository(db_session)

    activity_id = f"https://remote.example/activities/{uuid.uuid4()}"
    item1 = InboxItemORM(
        activity_id=activity_id,
        actor_id="https://remote.example/users/somebody",
        activity_type="Follow",
        raw_json=json.dumps({"id": activity_id, "type": "Follow"}),
        processed=False,
    )
    item2 = InboxItemORM(
        activity_id=activity_id,  # same PK — must violate constraint
        actor_id="https://remote.example/users/somebody",
        activity_type="Follow",
        raw_json=json.dumps({"id": activity_id, "type": "Follow"}),
        processed=False,
    )
    await inbox_repo.create(item1)
    with pytest.raises(IntegrityError):
        await inbox_repo.create(item2)
