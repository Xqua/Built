from __future__ import annotations

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from built.interface.schemas.base import AP_CONTEXT, APContext, APImage
from built.interface.schemas.models import ModelVersionAP


class _ActivityBase(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    context: APContext = Field(default=AP_CONTEXT, alias="@context")
    id: str = Field(...)
    actor: str = Field(...)
    to: list[str] = Field(default_factory=list)
    cc: list[str] = Field(default_factory=list)
    published: datetime = Field(...)


class FollowActivity(_ActivityBase):
    type: str = Field(default="Follow")
    # object is the actor URI being followed
    object: str = Field(...)


class AcceptActivity(_ActivityBase):
    type: str = Field(default="Accept")
    object: str | FollowActivity = Field(...)


class RejectActivity(_ActivityBase):
    type: str = Field(default="Reject")
    object: str | FollowActivity = Field(...)


class CreateActivity(_ActivityBase):
    type: str = Field(default="Create")
    object: ModelVersionAP = Field(...)


class UpdateActivity(_ActivityBase):
    type: str = Field(default="Update")
    object: ModelVersionAP = Field(...)


class DeleteActivity(_ActivityBase):
    type: str = Field(default="Delete")
    object: str = Field(...)


class LikeActivity(_ActivityBase):
    type: str = Field(default="Like")
    object: str = Field(...)


class AnnounceActivity(_ActivityBase):
    type: str = Field(default="Announce")
    object: str = Field(...)


class BuiltActivity(_ActivityBase):
    """Physical-realization activity. "I built this." Mastodon renders as a Note reply."""

    type: list[str] = Field(default=["Object", "Built"])
    object: str = Field(...)
    photo: APImage | None = Field(default=None)
    material: str | None = Field(default=None)
    machine: str | None = Field(default=None)
    notes: str | None = Field(default=None)


class PinActivity(_ActivityBase):
    """Pin activity — replication intent. Mastodon renders as a Like."""

    type: list[str] = Field(default=["Activity", "Pin"])
    object: str = Field(...)


class MirrorActivity(_ActivityBase):
    """Instance announces it holds a replica of a CID."""

    type: list[str] = Field(default=["Activity", "Mirror"])
    object: str = Field(...)
    cid: str = Field(...)
    gateway: str = Field(...)


class RemixActivity(_ActivityBase):
    """Remix — Create + derivedFrom. Mastodon renders as Create with inReplyTo."""

    type: list[str] = Field(default=["Create", "Remix"])
    # derivedFrom is mandatory on the embedded ModelVersionAP for a Remix.
    object: ModelVersionAP = Field(...)


class BuiltRequest(BaseModel):
    """Simple REST request body for submitting a Built activity.

    Does not require AP envelope fields — the server constructs the activity.
    """

    model_config = ConfigDict(populate_by_name=True)

    material: str | None = None
    machine: str | None = None
    notes: str | None = None
    photo_cid: str | None = None
    """Legacy single-photo CID. Prefer photo_cids for new submissions."""
    photo_cids: list[str] = []
    """Up to 4 IPFS CIDs for build photos. Bare CIDs, no ipfs:// prefix."""


# Union type for inbox POST parsing — ordered from most-specific to least-specific
# so Pydantic discriminates correctly via the `type` field.
InboxActivity = (
    RemixActivity
    | CreateActivity
    | UpdateActivity
    | DeleteActivity
    | FollowActivity
    | AcceptActivity
    | RejectActivity
    | LikeActivity
    | AnnounceActivity
    | BuiltActivity
    | PinActivity
    | MirrorActivity
)
