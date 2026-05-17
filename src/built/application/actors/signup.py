"""ActorSignupService — creates a new local actor account."""

import re
from datetime import UTC, datetime

from passlib.context import CryptContext

from built.domain.actors.entities import Actor, ActorId, create_local_actor
from built.infrastructure.config import Settings
from built.infrastructure.db.models import ActorORM
from built.infrastructure.db.repositories.actors import ActorRepository
from built.infrastructure.federation.signatures import generate_rsa_keypair

# Regex from 04-api-design.md §6 — username format for local actors.
_USERNAME_RE = re.compile(r"^[a-z0-9][a-z0-9_-]*[a-z0-9]$")

_pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")


def _to_domain(orm: ActorORM) -> Actor:
    """Map an ActorORM row to a domain Actor entity."""
    return Actor(
        id=ActorId(orm.id),
        username=orm.username,
        display_name=orm.display_name,
        domain=orm.domain,
        bio=orm.bio,
        inbox_url=orm.inbox_url,
        outbox_url=orm.outbox_url,
        followers_url=orm.followers_url,
        following_url=orm.following_url,
        public_key_pem=orm.public_key_pem,
        private_key_pem=orm.private_key_pem,
        is_local=orm.is_local,
        password_hash=orm.password_hash,
        avatar_url=orm.avatar_url,
        created_at=orm.created_at,
        updated_at=orm.updated_at,
    )


class ActorSignupService:
    def __init__(self, actor_repo: ActorRepository, settings: Settings) -> None:
        self._repo = actor_repo
        self._settings = settings

    async def signup(self, username: str, display_name: str, password: str) -> Actor:
        """Create a new local actor. Raises ValueError if username is taken or invalid."""
        if not _USERNAME_RE.match(username) or not (2 <= len(username) <= 30):
            raise ValueError(
                "username must be 2–30 characters matching [a-z0-9][a-z0-9_-]*[a-z0-9]"
            )

        existing = await self._repo.get_local_by_username(username)
        if existing is not None:
            raise ValueError(f"username '{username}' is already taken")

        password_hash = _pwd_context.hash(password)
        private_key_pem, public_key_pem = generate_rsa_keypair()

        domain = self._settings.instance_domain
        actor_id = f"{self._settings.base_url}/users/{username}"
        now = datetime.now(UTC)

        # build_local_actor is a domain factory; pass resolved primitives in.
        _ = create_local_actor(
            username=username,
            display_name=display_name,
            instance_domain=domain,
            password_hash=password_hash,
            public_key_pem=public_key_pem,
            private_key_pem=private_key_pem,
            now=now,
        )

        orm_actor = ActorORM(
            id=actor_id,
            username=username,
            domain=domain,
            display_name=display_name,
            bio=None,
            inbox_url=f"{actor_id}/inbox",
            outbox_url=f"{actor_id}/outbox",
            followers_url=f"{actor_id}/followers",
            following_url=f"{actor_id}/following",
            public_key_pem=public_key_pem,
            private_key_pem=private_key_pem,
            is_local=True,
            password_hash=password_hash,
            avatar_url=None,
        )

        created = await self._repo.create(orm_actor)
        return _to_domain(created)
