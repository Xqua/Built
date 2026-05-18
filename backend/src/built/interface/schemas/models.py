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
    build_count: int = Field(...)
    pin_count: int = Field(...)
    remix_count: int = Field(...)
    published_at: datetime = Field(...)
    derived_from: str | None = Field(default=None)


class ModelCreateRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(..., min_length=1, max_length=200)
    description: str = Field(..., max_length=5000)
    license: str = Field(...)
    format: ModelFormat = Field(...)
    tags: list[str] = Field(default_factory=list, max_length=20)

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
