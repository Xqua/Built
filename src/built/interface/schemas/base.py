from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field

# JSON-LD context list used on every AP object emitted by this instance.
AP_CONTEXT: list[str] = [
    "https://www.w3.org/ns/activitystreams",
    "https://built.xqua.org/ns/v1",
]

APContext = list[str]


class APObject(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    id: str = Field(...)
    type: str | list[str] = Field(...)
    published: datetime | None = Field(default=None)
    updated: datetime | None = Field(default=None)


class APLink(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    type: str = Field(default="Link")
    href: str = Field(...)
    mediaType: str | None = Field(default=None)


class APHashtag(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    type: str = Field(default="Hashtag")
    name: str = Field(...)
    href: str = Field(...)


class APImage(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    type: str = Field(default="Image")
    href: str = Field(...)
    mediaType: str = Field(...)
    width: int | None = Field(default=None)
    height: int | None = Field(default=None)


class OrderedCollection(BaseModel):
    model_config = ConfigDict(populate_by_name=True)

    context: APContext = Field(default=AP_CONTEXT, alias="@context")
    type: str = Field(default="OrderedCollection")
    id: str = Field(...)
    totalItems: int = Field(...)
    first: str | None = Field(default=None)
    orderedItems: list[Any] = Field(default_factory=list)


class OrderedCollectionPage(OrderedCollection):
    model_config = ConfigDict(populate_by_name=True)

    type: str = Field(default="OrderedCollectionPage")
    partOf: str = Field(...)
    orderedItems: list[Any] = Field(default_factory=list)
    next: str | None = Field(default=None)
    prev: str | None = Field(default=None)


class ProblemDetail(BaseModel):
    """RFC 7807 Problem Details for HTTP APIs."""

    model_config = ConfigDict(populate_by_name=True)

    type: str = Field(...)
    title: str = Field(...)
    status: int = Field(...)
    detail: str = Field(...)
    instance: str = Field(...)
