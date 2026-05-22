"""Additional unit tests for ModelPublishService and ModelInteractionService.

Covers branches not reached in test_model_publish.py:
- publish.py lines 81, 155, 159, 161, 276-288, 298-305
- interactions.py lines 58, 78-84, 101, 138-155
"""

from datetime import UTC, datetime
from unittest.mock import AsyncMock, MagicMock

import pytest

from built.application.models.interactions import ModelInteractionService
from built.application.models.publish import ModelPublishService
from built.infrastructure.db.models import ModelORM, ModelVersionORM
from built.infrastructure.db.repositories.models import ModelRepository

# ---------------------------------------------------------------------------
# Helpers (duplicated from test_model_publish.py for isolation)
# ---------------------------------------------------------------------------


def _make_settings(base_url: str = "https://built.test") -> MagicMock:
    s = MagicMock()
    s.base_url = base_url
    return s


def _make_ipfs(cid: str = "bafytest") -> MagicMock:
    ipfs = MagicMock()
    ipfs.add = AsyncMock(return_value=cid)
    ipfs.pin_add = AsyncMock(return_value=None)
    ipfs.gateway_url_for = MagicMock(side_effect=lambda c: f"https://built.test/ipfs/{c}")
    ipfs.ipfs_uri = MagicMock(side_effect=lambda c: f"ipfs://{c}")
    return ipfs


def _make_model_orm(
    *,
    author_id: str = "https://built.test/users/leo",
    slug: str = "bracket",
    deleted_at: datetime | None = None,
    is_parametric: bool = False,
) -> MagicMock:
    m = MagicMock(spec=ModelORM)
    m.id = f"https://built.test/users/leo/{slug}"
    m.slug = slug
    m.author_id = author_id
    m.title = "Bracket"
    m.format = "FCStd"
    m.description = "A bracket"
    m.license = "CC-BY-4.0"
    m.is_parametric = is_parametric
    m.status = "published"
    m.deleted_at = deleted_at
    return m


def _make_version_orm(
    *,
    version_number: int = 1,
    thumbnail_cid: str | None = None,
    derived_from_url: str | None = None,
) -> MagicMock:
    v = MagicMock(spec=ModelVersionORM)
    v.id = f"https://built.test/users/leo/bracket/v/{version_number}"
    v.model_id = "https://built.test/users/leo/bracket"
    v.version_number = version_number
    v.ipfs_cid = "bafytest"
    v.content_hash = "sha256:abc"
    v.file_size = 100
    v.media_type = "application/octet-stream"
    v.thumbnail_cid = thumbnail_cid
    v.derived_from_url = derived_from_url
    v.specs = None
    v.published_at = datetime(2026, 5, 17, tzinfo=UTC)
    return v


def _make_repo(
    existing_model: MagicMock | None = None,
    next_version: int = 2,
) -> MagicMock:
    repo = MagicMock(spec=ModelRepository)
    repo.get_by_author_slug = AsyncMock(return_value=None)
    repo.get_by_id = AsyncMock(return_value=existing_model)
    repo.create = AsyncMock(return_value=_make_model_orm())
    repo.create_version = AsyncMock(return_value=_make_version_orm())
    repo.get_next_version_number = AsyncMock(return_value=next_version)
    repo.add_tag = AsyncMock()
    repo.soft_delete = AsyncMock(side_effect=lambda m: m)
    return repo


# ---------------------------------------------------------------------------
# ModelPublishService — missing factory raises RuntimeError
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_create_model_without_factories_raises_runtime_error() -> None:
    """create_model raises RuntimeError when model_factory / version_factory are None."""
    repo = _make_repo()
    svc = ModelPublishService(
        model_repo=repo,
        ipfs=_make_ipfs(),
        settings=_make_settings(),
        model_factory=None,
        version_factory=None,
    )
    from built.interface.schemas.models import ModelCreateRequest

    with pytest.raises(RuntimeError, match="model_factory"):
        await svc.create_model(
            author_id="https://built.test/users/leo",
            request=ModelCreateRequest(
                name="Test",
                description="x",
                license="MIT",
                format="FCStd",
                tags=[],
            ),
            file_content=b"data",
            media_type="application/octet-stream",
            filename="test.FCStd",
        )


@pytest.mark.asyncio
async def test_publish_version_without_factory_raises_runtime_error() -> None:
    """publish_version raises RuntimeError when version_factory is None."""
    model = _make_model_orm()
    repo = _make_repo(existing_model=model)
    svc = ModelPublishService(
        model_repo=repo,
        ipfs=_make_ipfs(),
        settings=_make_settings(),
        version_factory=None,
    )

    with pytest.raises(RuntimeError, match="version_factory"):
        await svc.publish_version(
            model_id=model.id,
            author_id=model.author_id,
            file_content=b"data",
            media_type="application/octet-stream",
            filename="v2.FCStd",
            changelog=None,
        )


@pytest.mark.asyncio
async def test_publish_version_model_not_found_raises() -> None:
    """publish_version raises ValueError when the model does not exist."""
    repo = _make_repo(existing_model=None)
    svc = ModelPublishService(
        model_repo=repo,
        ipfs=_make_ipfs(),
        settings=_make_settings(),
        version_factory=ModelVersionORM,
    )

    with pytest.raises(ValueError, match="not found"):
        await svc.publish_version(
            model_id="https://built.test/users/leo/nonexistent",
            author_id="https://built.test/users/leo",
            file_content=b"data",
            media_type="application/octet-stream",
            filename="v2.FCStd",
            changelog=None,
        )


@pytest.mark.asyncio
async def test_publish_version_wrong_author_raises() -> None:
    """publish_version raises ValueError when the caller is not the model author."""
    model = _make_model_orm(author_id="https://built.test/users/leo")
    repo = _make_repo(existing_model=model)
    svc = ModelPublishService(
        model_repo=repo,
        ipfs=_make_ipfs(),
        settings=_make_settings(),
        version_factory=ModelVersionORM,
    )

    with pytest.raises(ValueError, match="not the author"):
        await svc.publish_version(
            model_id=model.id,
            author_id="https://built.test/users/other",
            file_content=b"data",
            media_type="application/octet-stream",
            filename="v2.FCStd",
            changelog=None,
        )


# ---------------------------------------------------------------------------
# ModelPublishService.delete_model
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_delete_model_model_not_found_raises() -> None:
    """delete_model raises ValueError when the model does not exist."""
    repo = _make_repo(existing_model=None)
    svc = ModelPublishService(
        model_repo=repo,
        ipfs=_make_ipfs(),
        settings=_make_settings(),
    )

    with pytest.raises(ValueError, match="not found"):
        await svc.delete_model("https://built.test/users/leo/none", "https://built.test/users/leo")


@pytest.mark.asyncio
async def test_delete_model_wrong_author_raises() -> None:
    """delete_model raises ValueError when the caller is not the model author."""
    model = _make_model_orm(author_id="https://built.test/users/leo")
    repo = _make_repo(existing_model=model)
    svc = ModelPublishService(
        model_repo=repo,
        ipfs=_make_ipfs(),
        settings=_make_settings(),
    )

    with pytest.raises(ValueError, match="not the author"):
        await svc.delete_model(model.id, "https://built.test/users/other")


@pytest.mark.asyncio
async def test_delete_model_already_deleted_is_idempotent() -> None:
    """delete_model returns the model unchanged when already deleted."""
    deleted_model = _make_model_orm(deleted_at=datetime(2026, 1, 1, tzinfo=UTC))
    repo = _make_repo(existing_model=deleted_model)
    svc = ModelPublishService(
        model_repo=repo,
        ipfs=_make_ipfs(),
        settings=_make_settings(),
    )

    result = await svc.delete_model(deleted_model.id, deleted_model.author_id)

    assert result is deleted_model
    repo.soft_delete.assert_not_called()


@pytest.mark.asyncio
async def test_delete_model_calls_soft_delete() -> None:
    """delete_model calls repo.soft_delete for a live model with correct author."""
    model = _make_model_orm()
    repo = _make_repo(existing_model=model)
    svc = ModelPublishService(
        model_repo=repo,
        ipfs=_make_ipfs(),
        settings=_make_settings(),
    )

    await svc.delete_model(model.id, model.author_id)

    repo.soft_delete.assert_awaited_once()


# ---------------------------------------------------------------------------
# ModelPublishService.build_model_version_rest
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_build_model_version_rest_no_thumbnail() -> None:
    """build_model_version_rest returns None thumbnail_url when no thumbnail_cid."""
    model = _make_model_orm()
    version = _make_version_orm(thumbnail_cid=None)
    svc = ModelPublishService(
        model_repo=_make_repo(),
        ipfs=_make_ipfs(),
        settings=_make_settings(),
    )

    rest = await svc.build_model_version_rest(model, version, build_count=5, pin_count=3)

    assert rest.thumbnail_url is None
    assert rest.build_count == 5
    assert rest.pin_count == 3


@pytest.mark.asyncio
async def test_build_model_version_rest_with_thumbnail() -> None:
    """build_model_version_rest returns HTTPS thumbnail_url when thumbnail_cid set."""
    model = _make_model_orm()
    version = _make_version_orm(thumbnail_cid="bafyTHUMB")
    ipfs = _make_ipfs()
    svc = ModelPublishService(
        model_repo=_make_repo(),
        ipfs=ipfs,
        settings=_make_settings(),
    )

    rest = await svc.build_model_version_rest(model, version, build_count=0, pin_count=0)

    assert rest.thumbnail_url is not None
    assert "bafyTHUMB" in rest.thumbnail_url


# ---------------------------------------------------------------------------
# ModelPublishService.build_model_version_ap — derived_from branch
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_build_model_version_ap_sets_in_reply_to_for_remix() -> None:
    """build_model_version_ap sets inReplyTo when version is a remix."""
    parent_url = "https://remote.example/users/bob/original"
    model = _make_model_orm()
    version = _make_version_orm(derived_from_url=parent_url)
    svc = ModelPublishService(
        model_repo=_make_repo(),
        ipfs=_make_ipfs(),
        settings=_make_settings(),
    )

    ap = await svc.build_model_version_ap(model, version, [])

    assert ap.derivedFrom == parent_url
    assert ap.inReplyTo == parent_url


@pytest.mark.asyncio
async def test_build_model_version_ap_no_in_reply_to_for_original() -> None:
    """build_model_version_ap sets inReplyTo=None for non-remix versions."""
    model = _make_model_orm()
    version = _make_version_orm(derived_from_url=None)
    svc = ModelPublishService(
        model_repo=_make_repo(),
        ipfs=_make_ipfs(),
        settings=_make_settings(),
    )

    ap = await svc.build_model_version_ap(model, version, [])

    assert ap.inReplyTo is None


# ---------------------------------------------------------------------------
# ModelInteractionService — missing factory raises RuntimeError
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_record_build_without_factory_raises_runtime_error() -> None:
    """record_build raises RuntimeError when build_factory is None."""
    repo = MagicMock(spec=ModelRepository)
    svc = ModelInteractionService(
        model_repo=repo,
        ipfs=_make_ipfs(),
        settings=_make_settings(),
        build_factory=None,
    )

    with pytest.raises(RuntimeError, match="build_factory"):
        await svc.record_build(
            builder_id="https://built.test/users/leo",
            model_version_id="v1",
            photo_cid=None,
            material=None,
            machine=None,
            notes=None,
        )


@pytest.mark.asyncio
async def test_create_model_with_tags_calls_add_tag() -> None:
    """create_model calls repo.add_tag for each tag when tag_factory is set."""
    repo = _make_repo()
    svc = ModelPublishService(
        model_repo=repo,
        ipfs=_make_ipfs(),
        settings=_make_settings(),
        model_factory=ModelORM,
        version_factory=ModelVersionORM,
        tag_factory=lambda **kwargs: MagicMock(),
    )
    from built.interface.schemas.models import ModelCreateRequest

    req = ModelCreateRequest(
        name="Tagged Model",
        description="desc",
        license="MIT",
        format="FCStd",
        tags=["bracket", "#printable"],
    )
    await svc.create_model(
        author_id="https://built.test/users/leo",
        request=req,
        file_content=b"data",
        media_type="application/octet-stream",
        filename="test.FCStd",
    )

    assert repo.add_tag.await_count == 2


@pytest.mark.asyncio
async def test_record_build_happy_path_returns_build() -> None:
    """record_build returns the build record on success."""
    from built.infrastructure.db.models import BuildORM

    expected_build = MagicMock(spec=BuildORM)
    repo = MagicMock(spec=ModelRepository)
    repo.add_build = AsyncMock(return_value=expected_build)

    svc = ModelInteractionService(
        model_repo=repo,
        ipfs=_make_ipfs(),
        settings=_make_settings(),
        build_factory=BuildORM,
    )

    result = await svc.record_build(
        builder_id="https://built.test/users/leo",
        model_version_id="https://built.test/users/leo/bracket/v/1",
        photo_cid=None,
        material=None,
        machine=None,
        notes=None,
    )

    assert result is expected_build
    repo.add_build.assert_awaited_once()


@pytest.mark.asyncio
async def test_pin_model_without_factory_raises_runtime_error() -> None:
    """pin_model raises RuntimeError when pin_factory is None."""
    repo = MagicMock(spec=ModelRepository)
    svc = ModelInteractionService(
        model_repo=repo,
        ipfs=_make_ipfs(),
        settings=_make_settings(),
        pin_factory=None,
    )

    with pytest.raises(RuntimeError, match="pin_factory"):
        await svc.pin_model(
            actor_id="https://built.test/users/leo",
            model_version_id="v1",
            activity_id="act1",
            ipfs_cid="bafytest",
        )


@pytest.mark.asyncio
async def test_pin_model_duplicate_raises_value_error() -> None:
    """pin_model raises ValueError on duplicate (actor_id, model_version_id)."""
    from sqlalchemy.exc import IntegrityError

    from built.infrastructure.db.models import PinORM

    repo = MagicMock(spec=ModelRepository)
    repo.add_pin = AsyncMock(side_effect=IntegrityError(None, None, Exception("uq_pin")))

    svc = ModelInteractionService(
        model_repo=repo,
        ipfs=_make_ipfs(),
        settings=_make_settings(),
        pin_factory=PinORM,
    )

    with pytest.raises(ValueError, match="already pinned"):
        await svc.pin_model(
            actor_id="https://built.test/users/leo",
            model_version_id="v1",
            activity_id="act1",
            ipfs_cid="bafytest",
        )


@pytest.mark.asyncio
async def test_record_mirror_without_factory_raises_runtime_error() -> None:
    """record_mirror raises RuntimeError when mirror_factory is None."""
    repo = MagicMock(spec=ModelRepository)
    svc = ModelInteractionService(
        model_repo=repo,
        ipfs=_make_ipfs(),
        settings=_make_settings(),
        mirror_factory=None,
    )

    with pytest.raises(RuntimeError, match="mirror_factory"):
        await svc.record_mirror(
            model_version_id="v1",
            instance_domain="remote.example",
            gateway_url="https://remote.example/ipfs",
            cid="bafytest",
        )


@pytest.mark.asyncio
async def test_create_model_without_tag_factory_skips_tags() -> None:
    """create_model succeeds when tag_factory is None — tags are simply not persisted."""
    repo = _make_repo()
    svc = ModelPublishService(
        model_repo=repo,
        ipfs=_make_ipfs(),
        settings=_make_settings(),
        model_factory=ModelORM,
        version_factory=ModelVersionORM,
        tag_factory=None,
    )
    from built.interface.schemas.models import ModelCreateRequest

    req = ModelCreateRequest(
        name="No Tags Model",
        description="desc",
        license="MIT",
        format="FCStd",
        tags=["ignored-tag"],
    )
    model, version = await svc.create_model(
        author_id="https://built.test/users/leo",
        request=req,
        file_content=b"data",
        media_type="application/octet-stream",
        filename="test.FCStd",
    )

    assert model is not None
    repo.add_tag.assert_not_called()


@pytest.mark.asyncio
async def test_record_mirror_happy_path() -> None:
    """record_mirror persists a mirror record and returns it."""
    from built.infrastructure.db.models import MirrorORM

    expected_mirror = MagicMock(spec=MirrorORM)
    repo = MagicMock(spec=ModelRepository)
    repo.add_mirror = AsyncMock(return_value=expected_mirror)

    svc = ModelInteractionService(
        model_repo=repo,
        ipfs=_make_ipfs(),
        settings=_make_settings(),
        mirror_factory=MirrorORM,
    )

    result = await svc.record_mirror(
        model_version_id="v1",
        instance_domain="remote.example",
        gateway_url="https://remote.example/ipfs",
        cid="bafytest",
    )

    assert result is expected_mirror
    repo.add_mirror.assert_awaited_once()
