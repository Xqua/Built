"""Domain port interfaces for model repositories.

Application layer depends on these Protocol interfaces, not on concrete
infrastructure implementations. This keeps the application layer free of
infrastructure dependencies.
"""

from datetime import datetime
from typing import Protocol


class _ModelLike(Protocol):
    """Structural type describing any model-shaped object (ORM or domain entity)."""

    id: str
    slug: str
    author_id: str
    title: str
    description: str
    format: str
    license: str
    is_parametric: bool
    status: str
    deleted_at: datetime | None


class _ModelVersionLike(Protocol):
    """Structural type describing any model-version-shaped object."""

    id: str
    model_id: str
    version_number: int
    ipfs_cid: str
    content_hash: str
    file_size: int
    media_type: str
    thumbnail_cid: str | None
    derived_from_url: str | None
    published_at: datetime


class _BuildLike(Protocol):
    id: str
    builder_id: str
    model_version_id: str


class _PinLike(Protocol):
    actor_id: str
    model_version_id: str
    activity_id: str


class _MirrorLike(Protocol):
    model_version_id: str
    instance_domain: str
    gateway_url: str
    ipfs_cid: str


class _TagLike(Protocol):
    model_id: str
    name: str


class ModelRepositoryPort(Protocol):
    async def get_by_id(
        self, model_id: str
    ) -> _ModelLike | None: ...  # pragma: no cover — unreachable: Protocol stub

    async def get_by_author_slug(
        self, author_id: str, slug: str
    ) -> _ModelLike | None: ...  # pragma: no cover — unreachable: Protocol stub

    async def create(
        self, model: _ModelLike
    ) -> _ModelLike: ...  # pragma: no cover — unreachable: Protocol stub

    async def get_version(
        self, model_id: str, version_number: int
    ) -> _ModelVersionLike | None: ...  # pragma: no cover — unreachable: Protocol stub

    async def get_latest_version(
        self, model_id: str
    ) -> _ModelVersionLike | None: ...  # pragma: no cover — unreachable: Protocol stub

    async def create_version(
        self, version: _ModelVersionLike
    ) -> _ModelVersionLike: ...  # pragma: no cover — unreachable: Protocol stub

    async def get_next_version_number(
        self, model_id: str
    ) -> int: ...  # pragma: no cover — unreachable: Protocol stub

    async def search(
        self,
        query: str | None,
        format: list[str] | None,
        license: list[str] | None,
        limit: int,
        cursor: str | None,
        has_builds: bool = False,
        has_remixes: bool = False,
        parametric: bool = False,
    ) -> tuple[list[_ModelLike], int]: ...  # pragma: no cover — unreachable: Protocol stub

    async def add_build(
        self, build: _BuildLike
    ) -> _BuildLike: ...  # pragma: no cover — unreachable: Protocol stub

    async def get_build_count(
        self, model_version_id: str
    ) -> int: ...  # pragma: no cover — unreachable: Protocol stub

    async def add_pin(
        self, pin: _PinLike
    ) -> _PinLike: ...  # pragma: no cover — unreachable: Protocol stub

    async def get_pin_count(
        self, model_version_id: str
    ) -> int: ...  # pragma: no cover — unreachable: Protocol stub

    async def add_mirror(
        self, mirror: _MirrorLike
    ) -> _MirrorLike: ...  # pragma: no cover — unreachable: Protocol stub

    async def add_tag(
        self, tag: _TagLike
    ) -> _TagLike: ...  # pragma: no cover — unreachable: Protocol stub

    async def get_tags(
        self, model_id: str
    ) -> list[str]: ...  # pragma: no cover — unreachable: Protocol stub

    async def list_versions(
        self, model_id: str
    ) -> list[_ModelVersionLike]: ...  # pragma: no cover — unreachable: Protocol stub

    async def soft_delete(
        self, model: _ModelLike
    ) -> _ModelLike: ...  # pragma: no cover — unreachable: Protocol stub
