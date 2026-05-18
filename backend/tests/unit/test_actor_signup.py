"""Unit tests for ActorSignupService."""

from datetime import UTC, datetime
from unittest.mock import AsyncMock, MagicMock

import pytest
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import rsa

from built.application.actors.signup import ActorSignupService
from built.application.actors.signup import _ph as _pwd_context
from built.infrastructure.db.models import ActorORM
from built.infrastructure.federation.signatures import generate_rsa_keypair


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
        private_key_pem="-----BEGIN PRIVATE KEY-----\nfake\n-----END PRIVATE KEY-----",
        is_local=True,
        password_hash=_pwd_context.hash("testpassword123"),
        avatar_url=None,
        created_at=now,
        updated_at=now,
    )


def _make_service(
    repo: AsyncMock,
    domain: str = "built.test",
    keypair_generator: object = None,
    actor_factory: object = None,
) -> ActorSignupService:
    """Construct ActorSignupService with injected factories for testing."""
    return ActorSignupService(
        actor_repo=repo,
        settings=_make_settings(domain),
        keypair_generator=keypair_generator or generate_rsa_keypair,
        actor_factory=actor_factory or ActorORM,
    )


@pytest.mark.asyncio
async def test_valid_signup_creates_actor_with_correct_urls() -> None:
    """Signup produces an Actor whose URLs follow the /users/{username} pattern."""
    domain = "built.test"
    username = "leo"
    repo = AsyncMock()
    repo.get_local_by_username.return_value = None
    repo.create.return_value = _make_orm_actor(username, domain)

    svc = _make_service(repo, domain)
    actor = await svc.signup(username, "Leo Builder", "supersecretpassword123")

    assert actor.id == f"https://{domain}/users/{username}"
    assert actor.inbox_url == f"https://{domain}/users/{username}/inbox"
    assert actor.outbox_url == f"https://{domain}/users/{username}/outbox"
    assert actor.followers_url == f"https://{domain}/users/{username}/followers"
    assert actor.following_url == f"https://{domain}/users/{username}/following"
    assert actor.domain == domain
    assert actor.username == username
    assert actor.is_local is True


@pytest.mark.asyncio
async def test_duplicate_username_raises_value_error() -> None:
    """Signup raises ValueError when the username is already taken."""
    repo = AsyncMock()
    repo.get_local_by_username.return_value = _make_orm_actor("leo")

    svc = _make_service(repo)
    with pytest.raises(ValueError, match="already taken"):
        await svc.signup("leo", "Leo Builder", "supersecretpassword123")


@pytest.mark.asyncio
async def test_password_is_hashed_and_differs_from_input() -> None:
    """The password stored on the ORM actor is a bcrypt hash, not the plaintext."""
    domain = "built.test"
    username = "alice"
    plaintext = "anothersecretpassword"

    captured_orm: list[ActorORM] = []

    async def _capture_create(orm: ActorORM) -> ActorORM:
        captured_orm.append(orm)
        now = datetime.now(UTC)
        orm.created_at = now
        orm.updated_at = now
        return orm

    repo = AsyncMock()
    repo.get_local_by_username.return_value = None
    repo.create.side_effect = _capture_create

    svc = _make_service(repo, domain)
    await svc.signup(username, "Alice", plaintext)

    assert len(captured_orm) == 1
    stored_hash = captured_orm[0].password_hash
    assert stored_hash is not None
    assert stored_hash != plaintext
    # Verify the hash actually verifies against the original password.
    assert _pwd_context.verify(stored_hash, plaintext)


@pytest.mark.asyncio
async def test_generated_keypair_is_valid_rsa2048() -> None:
    """The keypair generated during signup is a valid RSA-2048 key pair."""
    domain = "built.test"
    username = "bob"

    captured_orm: list[ActorORM] = []

    async def _capture_create(orm: ActorORM) -> ActorORM:
        captured_orm.append(orm)
        now = datetime.now(UTC)
        orm.created_at = now
        orm.updated_at = now
        return orm

    repo = AsyncMock()
    repo.get_local_by_username.return_value = None
    repo.create.side_effect = _capture_create

    svc = _make_service(repo, domain)
    await svc.signup(username, "Bob", "bobspassword123456")

    orm = captured_orm[0]
    assert orm.private_key_pem is not None

    private_key = serialization.load_pem_private_key(orm.private_key_pem.encode(), password=None)
    assert isinstance(private_key, rsa.RSAPrivateKey)
    assert private_key.key_size == 2048

    public_key = serialization.load_pem_public_key(orm.public_key_pem.encode())
    assert isinstance(public_key, rsa.RSAPublicKey)


@pytest.mark.asyncio
async def test_invalid_username_raises_value_error() -> None:
    """signup() raises ValueError for usernames that don't match the allowed pattern."""
    repo = AsyncMock()
    svc = _make_service(repo)
    with pytest.raises(ValueError, match="username must be"):
        await svc.signup("INVALID_CAPS", "Bad User", "securepassword123")


@pytest.mark.asyncio
async def test_actor_id_equals_https_domain_users_username() -> None:
    """Actor.id is exactly https://{domain}/users/{username}."""
    domain = "example.social"
    username = "tester"

    repo = AsyncMock()
    repo.get_local_by_username.return_value = None
    repo.create.return_value = _make_orm_actor(username, domain)

    svc = _make_service(repo, domain)
    actor = await svc.signup(username, "Tester", "securetestpassword")

    assert actor.id == f"https://{domain}/users/{username}"
