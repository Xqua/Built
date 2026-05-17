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
    inbox_url: str = Field(...)
    outbox_url: str = Field(...)
    public_key_pem: str = Field(...)
    # None for remote actors whose private key this instance does not hold.
    private_key_pem: str | None = Field(default=None)
    is_local: bool = Field(...)
    created_at: datetime = Field(...)
