"""Integration tests — actor lifecycle against real Postgres.

Every test in this module exercises the full ORM → Postgres round-trip:
creating actors, storing keypairs, establishing follow relationships, and
resolving actors via the WebFinger service.  No mocks are used for the
database layer.

Tests are isolated: each receives a ``db_session`` that is rolled back
after the test, so there is no persistent state between tests.
"""

import pytest

from built.infrastructure.db.models import ActorORM, FollowORM
from built.infrastructure.db.repositories.actors import ActorRepository
from built.infrastructure.federation.signatures import generate_rsa_keypair


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _make_actor(
    username: str,
    domain: str = "built.test",
    *,
    is_local: bool = True,
    private_key_pem: str | None = None,
    public_key_pem: str = "",
) -> ActorORM:
    """Construct an ActorORM ready for insertion."""
    base = f"http://{domain}/users/{username}"
    return ActorORM(
        id=base,
        username=username,
        domain=domain,
        display_name=username.capitalize(),
        bio=None,
        inbox_url=f"{base}/inbox",
        outbox_url=f"{base}/outbox",
        followers_url=f"{base}/followers",
        following_url=f"{base}/following",
        public_key_pem=public_key_pem,
        private_key_pem=private_key_pem,
        is_local=is_local,
        password_hash=None,
        avatar_url=None,
    )


# ---------------------------------------------------------------------------
# Tests
# ---------------------------------------------------------------------------


@pytest.mark.integration
async def test_signup_persists_actor(db_session, settings_obj):
    """Signup creates a real actor row in Postgres that can be retrieved."""
    private_pem, public_pem = generate_rsa_keypair()
    actor_orm = _make_actor("alice", public_key_pem=public_pem, private_key_pem=private_pem)

    repo = ActorRepository(db_session)
    saved = await repo.create(actor_orm)

    assert saved.id == "http://built.test/users/alice"
    assert saved.username == "alice"
    assert saved.domain == "built.test"
    assert saved.public_key_pem == public_pem

    # Retrieve by id to confirm the row actually made it to the DB.
    fetched = await repo.get_by_id("http://built.test/users/alice")
    assert fetched is not None
    assert fetched.username == "alice"


@pytest.mark.integration
async def test_keypair_roundtrip(db_session, settings_obj):
    """Private key stored in the DB decrypts correctly and signs a message."""
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import padding

    private_pem, public_pem = generate_rsa_keypair()
    actor_orm = _make_actor("bob", public_key_pem=public_pem, private_key_pem=private_pem)

    repo = ActorRepository(db_session)
    await repo.create(actor_orm)

    fetched = await repo.get_by_id("http://built.test/users/bob")
    assert fetched is not None
    assert fetched.private_key_pem is not None

    # Round-trip: load the key back from the DB value and sign a message.
    stored_private_pem = fetched.private_key_pem
    private_key = serialization.load_pem_private_key(stored_private_pem.encode(), password=None)
    message = b"hello built integration test"
    signature = private_key.sign(message, padding.PKCS1v15(), hashes.SHA256())

    # Verify with the stored public key.
    public_key = serialization.load_pem_public_key(fetched.public_key_pem.encode())
    # verify() raises if invalid; no return value
    public_key.verify(signature, message, padding.PKCS1v15(), hashes.SHA256())
    # If we reach here the round-trip succeeded.


@pytest.mark.integration
async def test_follow_creates_relationship(db_session, settings_obj):
    """Two actors, A follows B — follow relationship is persisted and queryable."""
    private_pem_a, public_pem_a = generate_rsa_keypair()
    private_pem_b, public_pem_b = generate_rsa_keypair()

    actor_a = _make_actor("carol", public_key_pem=public_pem_a, private_key_pem=private_pem_a)
    actor_b = _make_actor("dave", public_key_pem=public_pem_b, private_key_pem=private_pem_b)

    repo = ActorRepository(db_session)
    await repo.create(actor_a)
    await repo.create(actor_b)

    follow = FollowORM(
        follower_id=actor_a.id,
        following_id=actor_b.id,
        activity_id="https://built.test/activities/follow-carol-dave-001",
    )
    saved_follow = await repo.add_follow(follow)
    assert saved_follow.follower_id == actor_a.id
    assert saved_follow.following_id == actor_b.id

    # is_following should return True.
    assert await repo.is_following(actor_a.id, actor_b.id) is True
    # Reverse direction must be False.
    assert await repo.is_following(actor_b.id, actor_a.id) is False

    # get_followers returns actor_a when querying actor_b's followers.
    followers = await repo.get_followers(actor_b.id, limit=10, cursor=None)
    assert any(f.id == actor_a.id for f in followers)


@pytest.mark.integration
async def test_unfollow_removes_relationship(db_session, settings_obj):
    """Removing a follow deletes the row from the DB."""
    private_pem_e, public_pem_e = generate_rsa_keypair()
    private_pem_f, public_pem_f = generate_rsa_keypair()

    actor_e = _make_actor("eve", public_key_pem=public_pem_e, private_key_pem=private_pem_e)
    actor_f = _make_actor("frank", public_key_pem=public_pem_f, private_key_pem=private_pem_f)

    repo = ActorRepository(db_session)
    await repo.create(actor_e)
    await repo.create(actor_f)

    follow = FollowORM(
        follower_id=actor_e.id,
        following_id=actor_f.id,
        activity_id="https://built.test/activities/follow-eve-frank-001",
    )
    await repo.add_follow(follow)
    assert await repo.is_following(actor_e.id, actor_f.id) is True

    await repo.remove_follow(actor_e.id, actor_f.id)
    assert await repo.is_following(actor_e.id, actor_f.id) is False


@pytest.mark.integration
async def test_webfinger_resolves_local_actor(db_session, settings_obj):
    """WebFingerService resolves a real actor that was inserted into the DB."""
    from built.application.actors.webfinger import WebFingerService
    from built.infrastructure.db.repositories.actors import ActorRepository

    private_pem, public_pem = generate_rsa_keypair()
    actor_orm = _make_actor("grace", public_key_pem=public_pem, private_key_pem=private_pem)

    repo = ActorRepository(db_session)
    await repo.create(actor_orm)

    service = WebFingerService(actor_repo=repo, settings=settings_obj)
    jrd = await service.resolve("acct:grace@built.test")

    assert jrd.subject == "acct:grace@built.test"
    assert "http://built.test/users/grace" in jrd.aliases
    assert any(link.rel == "self" for link in jrd.links)


@pytest.mark.integration
async def test_webfinger_raises_for_unknown_actor(db_session, settings_obj):
    """WebFingerService raises ValueError for a username that is not in the DB."""
    from built.application.actors.webfinger import WebFingerService
    from built.infrastructure.db.repositories.actors import ActorRepository

    repo = ActorRepository(db_session)
    service = WebFingerService(actor_repo=repo, settings=settings_obj)

    with pytest.raises(ValueError, match="not found"):
        await service.resolve("acct:nobody@built.test")


@pytest.mark.integration
async def test_duplicate_actor_raises_integrity_error(db_session, settings_obj):
    """Inserting two actors with the same username+domain violates the unique constraint."""
    from sqlalchemy.exc import IntegrityError

    private_pem, public_pem = generate_rsa_keypair()
    actor1 = _make_actor("henry", public_key_pem=public_pem, private_key_pem=private_pem)
    actor2 = ActorORM(
        id="http://built.test/users/henry-alt",  # different PK
        username="henry",  # same username
        domain="built.test",  # same domain → unique constraint violation
        display_name="Henry Alt",
        bio=None,
        inbox_url="http://built.test/users/henry-alt/inbox",
        outbox_url="http://built.test/users/henry-alt/outbox",
        followers_url="http://built.test/users/henry-alt/followers",
        following_url="http://built.test/users/henry-alt/following",
        public_key_pem=public_pem,
        private_key_pem=None,
        is_local=False,
        password_hash=None,
        avatar_url=None,
    )

    repo = ActorRepository(db_session)
    await repo.create(actor1)

    with pytest.raises(IntegrityError):
        await repo.create(actor2)


@pytest.mark.integration
async def test_alembic_migrations_clean(engine):
    """All expected tables created by migrations are present in the database.

    The ``engine`` fixture already runs ``alembic upgrade head`` — this test
    just asserts on the observable result: all expected tables exist.
    """
    from sqlalchemy import inspect

    async with engine.connect() as conn:
        tables = await conn.run_sync(lambda c: inspect(c).get_table_names())

    expected = {
        "actors",
        "follows",
        "models",
        "model_versions",
        "builds",
        "pins",
        "mirrors",
        "inbox_items",
        "tags",
        "delivery_queue",
        "blocks",
        "defederations",
    }
    assert expected.issubset(set(tables)), (
        f"Missing tables: {expected - set(tables)}"
    )
