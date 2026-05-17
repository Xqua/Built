"""Domain port interfaces for actor repositories.

Application layer depends on these Protocol interfaces, not on concrete
infrastructure implementations. This keeps the application layer free of
infrastructure dependencies.
"""

from datetime import datetime
from typing import Protocol


class _ActorLike(Protocol):
    """Structural type describing any actor-shaped object (ORM or domain entity)."""

    id: str
    username: str
    display_name: str
    domain: str
    bio: str | None
    inbox_url: str
    outbox_url: str
    followers_url: str
    following_url: str
    public_key_pem: str
    private_key_pem: str | None
    is_local: bool
    password_hash: str | None
    avatar_url: str | None
    created_at: datetime
    updated_at: datetime


class _FollowLike(Protocol):
    """Structural type for follow objects."""

    follower_id: str
    following_id: str


class ActorRepositoryPort(Protocol):
    async def get_by_id(self, actor_id: str) -> _ActorLike | None: ...
    async def get_by_username_domain(self, username: str, domain: str) -> _ActorLike | None: ...
    async def get_local_by_username(self, username: str) -> _ActorLike | None: ...
    async def create(self, actor: _ActorLike) -> _ActorLike: ...
    async def get_followers(
        self, actor_id: str, limit: int, cursor: str | None
    ) -> list[_ActorLike]: ...
    async def get_following(
        self, actor_id: str, limit: int, cursor: str | None
    ) -> list[_ActorLike]: ...
    async def add_follow(self, follow: _FollowLike) -> _FollowLike: ...
    async def remove_follow(self, follower_id: str, following_id: str) -> None: ...
    async def is_following(self, follower_id: str, following_id: str) -> bool: ...
    async def count_followers(self, actor_id: str) -> int: ...
    async def count_following(self, actor_id: str) -> int: ...
