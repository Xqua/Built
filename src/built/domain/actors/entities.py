from datetime import datetime
from typing import NewType

from pydantic import BaseModel, ConfigDict, Field

ActorId = NewType("ActorId", str)


class Actor(BaseModel):
    """Domain entity representing a local or remote ActivityPub Person actor."""

    model_config = ConfigDict(frozen=True)

    id: ActorId = Field(...)
    username: str = Field(...)
    display_name: str = Field(...)
    domain: str = Field(...)
    bio: str | None = Field(default=None)
    inbox_url: str = Field(...)
    outbox_url: str = Field(...)
    followers_url: str = Field(...)
    following_url: str = Field(...)
    public_key_pem: str = Field(...)
    # None for remote actors whose private key this instance does not hold.
    private_key_pem: str | None = Field(default=None)
    is_local: bool = Field(...)
    password_hash: str | None = Field(default=None)
    avatar_url: str | None = Field(default=None)
    created_at: datetime = Field(...)
    updated_at: datetime = Field(...)


def create_local_actor(
    username: str,
    display_name: str,
    instance_domain: str,
    password_hash: str,
    public_key_pem: str,
    private_key_pem: str,
    now: datetime,
) -> Actor:
    """Factory that builds a complete local Actor from its primitive components.

    URL construction follows the canonical pattern defined in 04-api-design.md §6.
    """
    actor_id = f"https://{instance_domain}/users/{username}"
    return Actor(
        id=ActorId(actor_id),
        username=username,
        display_name=display_name,
        domain=instance_domain,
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
        created_at=now,
        updated_at=now,
    )
