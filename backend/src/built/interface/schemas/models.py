import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from built.interface.schemas.base import AP_CONTEXT, APContext, APHashtag, APImage

# SPDX short-form identifier pattern — permissive regex, full validation deferred to
# a SPDX library call in the application layer when needed.
_SPDX_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9\-\.+]*$")

ModelFormat = Literal["FCStd", "OpenSCAD", "CadQuery", "Build123d", "KiCad"]


class MainFile(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    type: str = Field(default="Link")
    # ipfs:// or https:// file location
    href: str = Field(...)
    mediaType: str = Field(...)
    fileSize: int = Field(...)
    # sha256:<hex> content integrity hash
    contentHash: str = Field(...)


class ParameterField(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    name: str = Field(...)
    type: Literal["number", "string", "boolean"] = Field(...)
    default: float | str | bool | None = Field(default=None)
    unit: str | None = Field(default=None)


class ParameterSchema(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    schema_url: str = Field(...)
    fields: list[ParameterField] = Field(default_factory=list)


class ModelVersionAP(BaseModel):
    """Full AP Model object for ActivityPub JSON-LD responses."""

    model_config = ConfigDict(populate_by_name=True)

    context: APContext = Field(default=AP_CONTEXT, alias="@context")
    type: list[str] = Field(default=["Object", "Model"])
    id: str = Field(...)
    url: str = Field(...)
    name: str = Field(...)
    attributedTo: str = Field(...)
    published: datetime = Field(...)
    to: list[str] = Field(default_factory=list)
    cc: list[str] = Field(default_factory=list)
    content: str = Field(...)
    summary: str = Field(...)
    license: str = Field(...)
    format: ModelFormat = Field(...)
    version: int = Field(...)
    mainFile: MainFile = Field(...)
    thumbnail: APImage | None = Field(default=None)
    mirrors: list[str] = Field(default_factory=list)
    parameters: ParameterSchema | None = Field(default=None)
    tag: list[APHashtag] = Field(default_factory=list)
    # attachment duplicates thumbnail with an HTTPS URL for Mastodon fallback rendering.
    attachment: list[APImage] = Field(default_factory=list)
    derivedFrom: str | None = Field(default=None)
    inReplyTo: str | None = Field(default=None)


class ModelVersionREST(BaseModel):
    """Simplified REST JSON representation."""

    model_config = ConfigDict(populate_by_name=True)

    id: str = Field(...)
    url: str = Field(...)
    name: str = Field(...)
    author: str = Field(...)
    version: int = Field(...)
    format: ModelFormat = Field(...)
    license: str = Field(...)
    file_url: str = Field(...)
    file_size: int = Field(...)
    content_hash: str = Field(...)
    thumbnail_url: str | None = Field(default=None)
    description: str | None = Field(default=None)
    tags: list[str] = Field(default_factory=list)
    is_parametric: bool = Field(default=False)
    build_count: int = Field(...)
    pin_count: int = Field(...)
    remix_count: int = Field(...)
    like_count: int = Field(default=0, description="Total likes on this model")
    liked_by_viewer: bool | None = Field(
        default=None,
        description="Whether the authenticated viewer has liked this model. Null when unauthenticated.",
    )
    pinned_by_viewer: bool | None = Field(
        default=None,
        description="Whether the authenticated viewer has pinned this model. Null when unauthenticated.",
    )
    bookmarked_by_viewer: bool | None = Field(
        default=None,
        description="Whether the authenticated viewer has bookmarked this model. Null when unauthenticated.",
    )
    published_at: datetime = Field(...)
    derived_from: str | None = Field(default=None)
    status: str = Field(default="published")
    specs: dict[str, object] | None = Field(default=None)


class ModelCreateRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(..., min_length=1, max_length=200)
    description: str = Field(..., max_length=5000)
    license: str = Field(...)
    format: ModelFormat = Field(...)
    tags: list[str] = Field(default_factory=list, max_length=20)
    is_parametric: bool = Field(default=False)

    @field_validator("license")
    @classmethod
    def license_is_spdx(cls, v: str) -> str:
        if not _SPDX_RE.match(v):
            raise ValueError("license must be a valid SPDX short-form identifier")
        return v

    @field_validator("tags")
    @classmethod
    def tags_length(cls, v: list[str]) -> list[str]:
        for tag in v:
            if len(tag) > 50:
                raise ValueError("each tag must be at most 50 characters")
        return v


class ModelVersionCreateRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    changelog: str | None = Field(default=None, max_length=1000)


# ---------------------------------------------------------------------------
# Comments
# ---------------------------------------------------------------------------


class CommentItem(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str = Field(...)
    author_username: str = Field(...)
    author_display_name: str = Field(...)
    author_avatar_url: str | None = Field(default=None)
    content_html: str = Field(...)
    in_reply_to_id: str | None = Field(default=None)
    published_at: datetime = Field(...)
    is_remote: bool = Field(...)


class CommentsResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    comments: list[CommentItem] = Field(default_factory=list)
    total: int = Field(...)
    next_cursor: str | None = Field(default=None)


class CreateCommentRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    content: str = Field(..., min_length=1, max_length=10000)
    in_reply_to_id: str | None = Field(default=None)


# ---------------------------------------------------------------------------
# Lineage
# ---------------------------------------------------------------------------


class LineageNode(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    url: str = Field(...)
    name: str | None = Field(default=None)
    author_username: str | None = Field(default=None)
    author_display_name: str | None = Field(default=None)
    thumbnail_url: str | None = Field(default=None)
    depth: int = Field(...)


class LineageResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    ancestors: list[LineageNode] = Field(default_factory=list)
    descendants: list[LineageNode] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Files list
# ---------------------------------------------------------------------------


class ModelFileItem(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    name: str = Field(...)
    format: str = Field(...)
    file_url: str = Field(...)
    file_size: int | None = Field(default=None)
    content_hash: str | None = Field(default=None)
    version_number: int = Field(...)
    published_at: datetime = Field(...)


class FilesResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    files: list[ModelFileItem] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Drafts
# ---------------------------------------------------------------------------


class DraftsResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    drafts: list[ModelVersionREST] = Field(default_factory=list)
