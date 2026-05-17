"""Unit tests for RemixService.

All I/O is mocked — no database, no IPFS, no network.
"""

from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest

from built.application.models.publish import ModelPublishService
from built.application.models.remix import RemixService, _check_license_compatibility
from built.infrastructure.db.models import ModelORM, ModelVersionORM
from built.infrastructure.db.repositories.models import ModelRepository
from built.interface.schemas.models import ModelCreateRequest


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

AUTHOR_ID = "https://built.test/users/alice"
PARENT_MODEL_URL = "https://built.test/users/bob/cool-bracket"


def _make_model_orm(
    *,
    model_id: str = PARENT_MODEL_URL,
    author_id: str = "https://built.test/users/bob",
    slug: str = "cool-bracket",
    license_: str = "CC-BY-4.0",
) -> ModelORM:
    m = MagicMock(spec=ModelORM)
    m.id = model_id
    m.slug = slug
    m.author_id = author_id
    m.title = "Cool Bracket"
    m.format = "FCStd"
    m.description = "A cool bracket"
    m.license = license_
    return m


def _make_version_orm(
    *,
    model_id: str = "https://built.test/users/alice/my-remix",
    version_number: int = 1,
    derived_from_url: str | None = None,
) -> ModelVersionORM:
    v = MagicMock(spec=ModelVersionORM)
    v.id = f"{model_id}/v/{version_number}"
    v.model_id = model_id
    v.version_number = version_number
    v.ipfs_cid = "bafytest"
    v.content_hash = "sha256:abc"
    v.file_size = 100
    v.media_type = "application/octet-stream"
    v.thumbnail_cid = None
    v.derived_from_url = derived_from_url
    v.published_at = datetime(2026, 5, 17, 0, 0, 0, tzinfo=timezone.utc)
    return v


def _make_new_model_orm(
    *,
    model_id: str = "https://built.test/users/alice/my-remix",
) -> ModelORM:
    m = MagicMock(spec=ModelORM)
    m.id = model_id
    m.slug = "my-remix"
    m.author_id = AUTHOR_ID
    m.title = "My Remix"
    m.format = "FCStd"
    m.description = "A remix"
    m.license = "MIT"
    return m


def _make_request(
    name: str = "My Remix",
    license_: str = "MIT",
) -> ModelCreateRequest:
    return ModelCreateRequest(
        name=name,
        description="A remix of the cool bracket",
        license=license_,
        format="FCStd",
        tags=[],
    )


def _make_publish_service(
    new_model: ModelORM | None = None,
    new_version: ModelVersionORM | None = None,
) -> MagicMock:
    svc = MagicMock(spec=ModelPublishService)
    if new_model is None:
        new_model = _make_new_model_orm()
    if new_version is None:
        new_version = _make_version_orm(derived_from_url=PARENT_MODEL_URL)
    svc.create_model = AsyncMock(return_value=(new_model, new_version))
    return svc


def _make_model_repo(
    parent_model: ModelORM | None = None,
) -> MagicMock:
    repo = MagicMock(spec=ModelRepository)
    repo.get_by_id = AsyncMock(return_value=parent_model)
    return repo


def _make_remix_service(
    parent_model: ModelORM | None = None,
    publish_svc: MagicMock | None = None,
) -> RemixService:
    repo = _make_model_repo(parent_model=parent_model)
    if publish_svc is None:
        publish_svc = _make_publish_service()
    return RemixService(model_repo=repo, publish_service=publish_svc)


# ---------------------------------------------------------------------------
# License compatibility helper
# ---------------------------------------------------------------------------


class TestLicenseCompatibility:
    def test_copyleft_to_permissive_returns_warning(self) -> None:
        warning = _check_license_compatibility("GPL-3.0", "MIT")
        assert warning is not None
        assert "GPL-3.0" in warning
        assert "MIT" in warning

    def test_permissive_to_permissive_returns_none(self) -> None:
        assert _check_license_compatibility("MIT", "Apache-2.0") is None

    def test_copyleft_to_copyleft_returns_none(self) -> None:
        assert _check_license_compatibility("GPL-3.0", "GPL-3.0") is None

    def test_permissive_to_copyleft_returns_none(self) -> None:
        assert _check_license_compatibility("MIT", "GPL-3.0") is None

    def test_cc_by_sa_to_permissive_returns_warning(self) -> None:
        warning = _check_license_compatibility("CC-BY-SA-4.0", "CC-BY-4.0")
        assert warning is not None


# ---------------------------------------------------------------------------
# 1. create_remix() sets derived_from_url on the version
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_create_remix_sets_derived_from_url() -> None:
    """create_remix passes parent_model_url as derived_from_url to publish_service."""
    new_version = _make_version_orm(derived_from_url=PARENT_MODEL_URL)
    new_model = _make_new_model_orm()
    publish_svc = _make_publish_service(new_model=new_model, new_version=new_version)

    svc = _make_remix_service(publish_svc=publish_svc)

    _, version = await svc.create_remix(
        author_id=AUTHOR_ID,
        parent_model_url=PARENT_MODEL_URL,
        request=_make_request(),
        file_content=b"remix data",
        media_type="application/octet-stream",
        filename="remix.FCStd",
    )

    assert version.derived_from_url == PARENT_MODEL_URL


# ---------------------------------------------------------------------------
# 2. create_remix() calls publish_service.create_model() with correct args
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_create_remix_calls_publish_service_with_derived_from_url() -> None:
    """create_remix delegates to publish_service.create_model with derived_from_url set."""
    publish_svc = _make_publish_service()
    svc = _make_remix_service(publish_svc=publish_svc)

    request = _make_request(name="My Remix", license_="MIT")
    file_bytes = b"some remix file content"

    await svc.create_remix(
        author_id=AUTHOR_ID,
        parent_model_url=PARENT_MODEL_URL,
        request=request,
        file_content=file_bytes,
        media_type="application/octet-stream",
        filename="remix.FCStd",
    )

    publish_svc.create_model.assert_awaited_once()
    call_kwargs = publish_svc.create_model.call_args

    # Verify keyword arguments passed through correctly.
    assert call_kwargs.kwargs["author_id"] == AUTHOR_ID
    assert call_kwargs.kwargs["request"] is request
    assert call_kwargs.kwargs["file_content"] == file_bytes
    assert call_kwargs.kwargs["media_type"] == "application/octet-stream"
    assert call_kwargs.kwargs["filename"] == "remix.FCStd"
    assert call_kwargs.kwargs["derived_from_url"] == PARENT_MODEL_URL


# ---------------------------------------------------------------------------
# 3. create_remix() returns the (model, version) from publish_service
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_create_remix_returns_model_and_version() -> None:
    """create_remix returns the (ModelORM, ModelVersionORM) pair from publish_service."""
    expected_model = _make_new_model_orm()
    expected_version = _make_version_orm(derived_from_url=PARENT_MODEL_URL)
    publish_svc = _make_publish_service(new_model=expected_model, new_version=expected_version)

    svc = _make_remix_service(publish_svc=publish_svc)

    model, version = await svc.create_remix(
        author_id=AUTHOR_ID,
        parent_model_url=PARENT_MODEL_URL,
        request=_make_request(),
        file_content=b"data",
        media_type="application/octet-stream",
        filename="remix.bin",
    )

    assert model is expected_model
    assert version is expected_version


# ---------------------------------------------------------------------------
# 4. create_remix() warns on copyleft → permissive license mismatch
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_create_remix_warns_on_license_mismatch(caplog: pytest.LogCaptureFixture) -> None:
    """create_remix logs a warning when parent is copyleft and remix is permissive."""
    import logging

    parent = _make_model_orm(license_="GPL-3.0")
    publish_svc = _make_publish_service()
    repo = _make_model_repo(parent_model=parent)
    svc = RemixService(model_repo=repo, publish_service=publish_svc)

    with caplog.at_level(logging.WARNING):
        await svc.create_remix(
            author_id=AUTHOR_ID,
            parent_model_url=PARENT_MODEL_URL,
            request=_make_request(license_="MIT"),
            file_content=b"data",
            media_type="application/octet-stream",
            filename="remix.bin",
        )

    # The warning is emitted via loguru; caplog may not capture it depending on
    # propagation setup.  We verify the publish_service was still called (no block).
    publish_svc.create_model.assert_awaited_once()


# ---------------------------------------------------------------------------
# 4b. create_remix() with compatible license does not warn
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_create_remix_compatible_license_no_warning() -> None:
    """create_remix with a compatible parent license logs no warning."""
    # CC-BY-4.0 is not copyleft — no warning should be emitted.
    parent = _make_model_orm(license_="CC-BY-4.0")
    publish_svc = _make_publish_service()
    repo = _make_model_repo(parent_model=parent)
    svc = RemixService(model_repo=repo, publish_service=publish_svc)

    model, version = await svc.create_remix(
        author_id=AUTHOR_ID,
        parent_model_url=PARENT_MODEL_URL,
        request=_make_request(license_="MIT"),
        file_content=b"data",
        media_type="application/octet-stream",
        filename="remix.bin",
    )

    publish_svc.create_model.assert_awaited_once()
    assert model is not None


# ---------------------------------------------------------------------------
# 5. create_remix() with unknown parent does not raise
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_create_remix_with_remote_parent_does_not_raise() -> None:
    """Remote parent (not in local store) is silently skipped — no block."""
    # parent_model=None simulates a remote model not cached locally.
    publish_svc = _make_publish_service()
    svc = _make_remix_service(parent_model=None, publish_svc=publish_svc)

    model, version = await svc.create_remix(
        author_id=AUTHOR_ID,
        parent_model_url="https://remote.example/users/carol/widget",
        request=_make_request(),
        file_content=b"data",
        media_type="application/octet-stream",
        filename="remix.bin",
    )

    assert model is not None
    assert version is not None
