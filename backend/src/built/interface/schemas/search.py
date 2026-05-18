from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from built.interface.schemas.models import ModelFormat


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
    # The instance that hosts this model (relevant for federated search results).
    instance: str = Field(...)
    relevance_score: float | None = Field(default=None)


class SearchResponse(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    query: str | None = Field(default=None)
    total: int = Field(...)
    results: list[SearchResultItem] = Field(default_factory=list)
    next_cursor: str | None = Field(default=None)
