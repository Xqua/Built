from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

from built.interface.schemas.models import ModelFormat

SearchType = Literal["model", "actor", "build", "collection", "tag"]


class SearchResultItem(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str = Field(...)
    url: str = Field(...)
    name: str = Field(...)
    author: str = Field(...)
    version: int = Field(...)
    format: ModelFormat = Field(...)
    license: str = Field(...)
    thumbnail_url: str | None = Field(default=None)
    build_count: int = Field(...)
    pin_count: int = Field(...)
    published_at: datetime = Field(...)
    instance: str = Field(...)
    relevance_score: float | None = Field(default=None)


class SearchResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    query: str | None = Field(default=None)
    total: int = Field(...)
    results: list[SearchResultItem] = Field(default_factory=list)
    next_cursor: str | None = Field(default=None)


class ActorSearchItem(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str
    url: str
    username: str
    display_name: str
    avatar_url: str | None = None
    bio: str | None = None
    model_count: int = 0


class BuildSearchItem(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str
    url: str
    builder_username: str
    builder_display_name: str
    builder_avatar_url: str | None = None
    model_title: str
    model_url: str
    notes: str | None = None
    material: str | None = None
    machine: str | None = None
    photo_url: str | None = None
    created_at: datetime


class CollectionSearchItem(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str
    url: str
    name: str
    description: str
    owner_username: str
    model_count: int = 0
    created_at: datetime


class TagSearchItem(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    name: str
    model_count: int


class ActorSearchResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    query: str | None = None
    total: int
    results: list[ActorSearchItem] = Field(default_factory=list)
    next_cursor: str | None = None


class BuildSearchResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    query: str | None = None
    total: int
    results: list[BuildSearchItem] = Field(default_factory=list)
    next_cursor: str | None = None


class CollectionSearchResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    query: str | None = None
    total: int
    results: list[CollectionSearchItem] = Field(default_factory=list)
    next_cursor: str | None = None


class TagSearchResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    query: str | None = None
    total: int
    results: list[TagSearchItem] = Field(default_factory=list)
