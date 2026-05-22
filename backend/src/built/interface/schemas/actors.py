import re
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator

from built.interface.schemas.base import AP_CONTEXT, APContext, APImage


class PublicKey(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str = Field(...)
    owner: str = Field(...)
    publicKeyPem: str = Field(...)


class PersonAP(BaseModel):
    """Full AP Person object for ActivityPub JSON-LD responses."""

    model_config = ConfigDict(populate_by_name=True)

    context: APContext = Field(default=AP_CONTEXT, alias="@context")
    type: str = Field(default="Person")
    id: str = Field(...)
    url: str = Field(...)
    name: str = Field(...)
    preferredUsername: str = Field(...)
    summary: str | None = Field(default=None)
    icon: APImage | None = Field(default=None)
    inbox: str = Field(...)
    outbox: str = Field(...)
    followers: str = Field(...)
    following: str = Field(...)
    publicKey: PublicKey = Field(...)
    published: datetime = Field(...)


class PersonREST(BaseModel):
    """Simplified REST JSON representation — no AP envelope."""

    model_config = ConfigDict(populate_by_name=True)

    id: str = Field(...)
    username: str = Field(...)
    display_name: str = Field(...)
    bio: str | None = Field(default=None)
    avatar_url: str | None = Field(default=None)
    model_count: int = Field(...)
    build_count: int = Field(default=0)
    remix_count: int = Field(default=0)
    follower_count: int = Field(...)
    following_count: int = Field(...)
    is_following: bool | None = Field(default=None)
    joined_at: datetime = Field(...)


_USERNAME_RE = re.compile(r"^[a-z0-9][a-z0-9_-]*[a-z0-9]$")


class ActorSignupRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    username: str = Field(..., min_length=2, max_length=30)
    display_name: str = Field(...)
    # min 12 chars per playbook security baseline
    password: str = Field(..., min_length=12)
    email: str | None = Field(default=None)

    @field_validator("username")
    @classmethod
    def username_pattern(cls, v: str) -> str:
        if not _USERNAME_RE.match(v):
            raise ValueError("username must match [a-z0-9][a-z0-9_-]*[a-z0-9]")
        return v


class ActorLoginRequest(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    username: str = Field(...)
    password: str = Field(...)


class AuthTokenResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    access_token: str = Field(...)
    token_type: str = Field(default="bearer")
    actor_id: str = Field(...)
