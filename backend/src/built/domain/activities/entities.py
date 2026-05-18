from datetime import datetime
from enum import StrEnum

from pydantic import BaseModel, ConfigDict, Field


class ActivityType(StrEnum):
    Create = "Create"
    Update = "Update"
    Delete = "Delete"
    Follow = "Follow"
    Accept = "Accept"
    Reject = "Reject"
    Like = "Like"
    Announce = "Announce"
    Built = "Built"
    Pin = "Pin"
    Mirror = "Mirror"
    Remix = "Remix"


class Activity(BaseModel):
    """Domain entity representing a received or emitted ActivityPub activity."""

    model_config = ConfigDict(frozen=True)

    id: str = Field(...)
    type: ActivityType = Field(...)
    actor_url: str = Field(...)
    object_url: str = Field(...)
    # Full AP JSON payload preserved for re-delivery and debugging.
    raw: dict[str, object] = Field(...)
    received_at: datetime = Field(...)
