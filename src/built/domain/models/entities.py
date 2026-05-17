from datetime import datetime
from typing import NewType

from pydantic import BaseModel, ConfigDict, Field

from built.domain.actors.entities import ActorId

ModelId = NewType("ModelId", str)
VersionId = NewType("VersionId", str)


class Model(BaseModel):
    """Domain entity representing a parametric model and its stable identity."""

    model_config = ConfigDict(frozen=True)

    id: ModelId = Field(...)
    slug: str = Field(...)
    author_id: ActorId = Field(...)
    title: str = Field(...)
    description: str = Field(...)
    format: str = Field(...)
    license: str = Field(...)
    created_at: datetime = Field(...)


class ModelVersion(BaseModel):
    """Domain entity representing one immutable, content-addressed version of a Model."""

    model_config = ConfigDict(frozen=True)

    id: VersionId = Field(...)
    model_id: ModelId = Field(...)
    version_number: int = Field(...)
    ipfs_cid: str = Field(...)
    content_hash: str = Field(...)
    file_size: int = Field(...)
    build_count: int = Field(...)
    pin_count: int = Field(...)
    published_at: datetime = Field(...)
    # Set when this version is a remix of another model.
    derived_from_url: str | None = Field(default=None)
