"""Unit tests for ModelPublishService and ModelInteractionService.

All I/O (IPFS, database) is mocked. No network or database connection required.
"""

import hashlib
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest

from built.application.models.interactions import ModelInteractionService
from built.application.models.publish import ModelPublishService, _compute_content_hash
from built.infrastructure.db.models import ModelORM, ModelVersionORM
from built.infrastructure.db.repositories.models import ModelRepository


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _make_settings(base_url: str = "https://built.club") -> MagicMock:
    s = MagicMock()
    s.base_url = base_url
    return s


def _make_ipfs(cid: str = "bafytest123") -> MagicMock:
    ipfs = MagicMock()
    ipfs.add = AsyncMock(return_value=cid)
    ipfs.pin_add = AsyncMock(return_value=None)
    ipfs.pin_ls = AsyncMock(return_value=True)
    ipfs.gateway_url_for = MagicMock(
        side_effect=lambda c: f"https://built.club/ipfs/{c}"
    )
    ipfs.ipfs_uri = MagicMock(side_effect=lambda c: f"ipfs://{c}")
    return ipfs


def _make_model_orm(
    *,
    author_id: str = "https://built.club/users/leo",
    slug: str = "my-bracket",
    title: str = "My Bracket",
    model_format: str = "FCStd",
    description: str = "A bracket",
    license_: str = "CC-BY-4.0",
) -> ModelORM:
    m = MagicMock(spec=ModelORM)
    m.id = f"https://built.club/users/leo/{slug}"
    m.slug = slug
    m.author_id = author_id
    m.title = title
    m.format = model_format
    m.description = description
    m.license = license_
    return m


def _make_version_orm(
    *,
    model_id: str = "https://built.club/users/leo/my-bracket",
    version_number: int = 1,
    cid: str = "bafytest123",
    content_hash: str = "sha256:abc",
    file_size: int = 100,
    media_type: str = "application/octet-stream",
    thumbnail_cid: str | None = None,
    derived_from_url: str | None = None,
) -> ModelVersionORM:
    v = MagicMock(spec=ModelVersionORM)
    v.id = f"{model_id}/v/{version_number}"
    v.model_id = model_id
    v.version_number = version_number
    v.ipfs_cid = cid
    v.content_hash = content_hash
    v.file_size = file_size
    v.media_type = media_type
    v.thumbnail_cid = thumbnail_cid
    v.derived_from_url = derived_from_url
    v.published_at = datetime(2026, 5, 17, 0, 0, 0, tzinfo=timezone.utc)
    return v


def _make_repo(
    *,
    existing_model: ModelORM | None = None,
    created_model: ModelORM | None = None,
    created_version: ModelVersionORM | None = None,
    next_version_number: int = 1,
) -> MagicMock:
    repo = MagicMock(spec=ModelRepository)
    repo.get_by_author_slug = AsyncMock(return_value=existing_model)
    repo.get_by_id = AsyncMock(
        return_value=created_model or existing_model
    )
    repo.create = AsyncMock(return_value=created_model or _make_model_orm())
    repo.create_version = AsyncMock(
        return_value=created_version or _make_version_orm(version_number=next_version_number)
    )
    repo.get_next_version_number = AsyncMock(return_value=next_version_number)
    repo.add_tag = AsyncMock()
    return repo


def _make_publish_service(
    repo: MagicMock | None = None,
    ipfs: MagicMock | None = None,
) -> ModelPublishService:
    from built.infrastructure.db.models import ModelORM, ModelVersionORM, TagORM

    return ModelPublishService(
        model_repo=repo or _make_repo(),
        ipfs=ipfs or _make_ipfs(),
        settings=_make_settings(),
        model_factory=ModelORM,
        version_factory=ModelVersionORM,
        tag_factory=TagORM,
    )


# ---------------------------------------------------------------------------
# _compute_content_hash
# ---------------------------------------------------------------------------


class TestComputeContentHash:
    def test_format_is_sha256_colon_hex(self) -> None:
        content = b"hello world"
        result = _compute_content_hash(content)
        assert result.startswith("sha256:")
        hex_part = result[len("sha256:"):]
        assert len(hex_part) == 64
        assert all(c in "0123456789abcdef" for c in hex_part)

    def test_matches_stdlib_sha256(self) -> None:
        content = b"parametric bracket data"
        expected = "sha256:" + hashlib.sha256(content).hexdigest()
        assert _compute_content_hash(content) == expected


# ---------------------------------------------------------------------------
# ModelPublishService.create_model
# ---------------------------------------------------------------------------


class TestCreateModel:
    @pytest.fixture
    def file_content(self) -> bytes:
        return b"fake fcstd file bytes"

    @pytest.mark.asyncio
    async def test_content_hash_correct(self, file_content: bytes) -> None:
        """create_model computes the correct sha256 content_hash."""
        repo = _make_repo()
        ipfs = _make_ipfs(cid="bafyXYZ")
        svc = _make_publish_service(repo=repo, ipfs=ipfs)

        from built.interface.schemas.models import ModelCreateRequest

        req = ModelCreateRequest(
            name="My Bracket",
            description="A parametric bracket",
            license="CC-BY-4.0",
            format="FCStd",
            tags=[],
        )
        await svc.create_model(
            author_id="https://built.club/users/leo",
            request=req,
            file_content=file_content,
            media_type="application/octet-stream",
            filename="bracket.FCStd",
        )

        # The version ORM passed to create_version must have the correct hash.
        call_args = repo.create_version.call_args
        assert call_args is not None
        version_arg: ModelVersionORM = call_args.args[0]
        expected_hash = "sha256:" + hashlib.sha256(file_content).hexdigest()
        assert version_arg.content_hash == expected_hash

    @pytest.mark.asyncio
    async def test_calls_ipfs_add_with_file_content(self, file_content: bytes) -> None:
        """create_model calls ipfs.add() with the exact file bytes."""
        repo = _make_repo()
        ipfs = _make_ipfs()
        svc = _make_publish_service(repo=repo, ipfs=ipfs)

        from built.interface.schemas.models import ModelCreateRequest

        req = ModelCreateRequest(
            name="My Bracket",
            description="desc",
            license="CC-BY-4.0",
            format="FCStd",
            tags=[],
        )
        await svc.create_model(
            author_id="https://built.club/users/leo",
            request=req,
            file_content=file_content,
            media_type="application/octet-stream",
            filename="bracket.FCStd",
        )

        ipfs.add.assert_awaited_once_with(file_content, "bracket.FCStd")

    @pytest.mark.asyncio
    async def test_calls_ipfs_pin_add_with_returned_cid(self, file_content: bytes) -> None:
        """create_model calls ipfs.pin_add() with the CID returned by ipfs.add()."""
        expected_cid = "bafyPINNED"
        repo = _make_repo()
        ipfs = _make_ipfs(cid=expected_cid)
        svc = _make_publish_service(repo=repo, ipfs=ipfs)

        from built.interface.schemas.models import ModelCreateRequest

        req = ModelCreateRequest(
            name="My Bracket",
            description="desc",
            license="CC-BY-4.0",
            format="FCStd",
            tags=[],
        )
        await svc.create_model(
            author_id="https://built.club/users/leo",
            request=req,
            file_content=file_content,
            media_type="application/octet-stream",
            filename="bracket.FCStd",
        )

        ipfs.pin_add.assert_awaited_once_with(expected_cid)

    @pytest.mark.asyncio
    async def test_duplicate_slug_raises_value_error(self, file_content: bytes) -> None:
        """create_model raises ValueError when the slug already exists for this author."""
        existing = _make_model_orm(slug="my-bracket")
        repo = _make_repo(existing_model=existing)
        svc = _make_publish_service(repo=repo)

        from built.interface.schemas.models import ModelCreateRequest

        req = ModelCreateRequest(
            name="My Bracket",  # slugifies to "my-bracket" — conflicts with existing
            description="desc",
            license="CC-BY-4.0",
            format="FCStd",
            tags=[],
        )
        with pytest.raises(ValueError, match="already taken"):
            await svc.create_model(
                author_id="https://built.club/users/leo",
                request=req,
                file_content=file_content,
                media_type="application/octet-stream",
                filename="bracket.FCStd",
            )


# ---------------------------------------------------------------------------
# ModelPublishService.publish_version
# ---------------------------------------------------------------------------


class TestPublishVersion:
    @pytest.mark.asyncio
    async def test_version_number_increments_to_two(self) -> None:
        """publish_version uses the next version number from the repository."""
        model = _make_model_orm()
        version2 = _make_version_orm(version_number=2)
        repo = _make_repo(existing_model=model, created_version=version2, next_version_number=2)
        ipfs = _make_ipfs()
        svc = _make_publish_service(repo=repo, ipfs=ipfs)

        result = await svc.publish_version(
            model_id=model.id,
            author_id=model.author_id,
            file_content=b"v2 content",
            media_type="application/octet-stream",
            filename="v2.FCStd",
            changelog="Fixed dimensions",
        )

        assert result.version_number == 2


# ---------------------------------------------------------------------------
# ModelPublishService.build_model_version_ap
# ---------------------------------------------------------------------------


class TestBuildModelVersionAP:
    @pytest.mark.asyncio
    async def test_type_array_includes_object_and_model(self) -> None:
        """AP type field must be ['Object', 'Model'] per spec."""
        model = _make_model_orm()
        version = _make_version_orm()
        svc = _make_publish_service()

        ap = await svc.build_model_version_ap(model, version, ["bracket"])

        assert "Object" in ap.type
        assert "Model" in ap.type

    @pytest.mark.asyncio
    async def test_attachment_uses_https_gateway_url(self) -> None:
        """attachment[] must use an HTTPS URL (not ipfs://) for Mastodon fallback rendering."""
        model = _make_model_orm()
        version = _make_version_orm(thumbnail_cid="bafyTHUMB")
        ipfs = _make_ipfs()
        svc = _make_publish_service(ipfs=ipfs)

        ap = await svc.build_model_version_ap(model, version, [])

        assert len(ap.attachment) == 1
        href = ap.attachment[0].href
        # Must be an HTTPS URL, not an ipfs:// URI.
        assert href.startswith("https://")
        assert "bafyTHUMB" in href

    @pytest.mark.asyncio
    async def test_attachment_not_present_without_thumbnail(self) -> None:
        """attachment must be empty when there is no thumbnail_cid."""
        model = _make_model_orm()
        version = _make_version_orm(thumbnail_cid=None)
        svc = _make_publish_service()

        ap = await svc.build_model_version_ap(model, version, [])

        assert ap.attachment == []


# ---------------------------------------------------------------------------
# ModelInteractionService.record_build
# ---------------------------------------------------------------------------


class TestRecordBuild:
    @pytest.mark.asyncio
    async def test_duplicate_build_raises_value_error(self) -> None:
        """record_build raises ValueError on duplicate (builder_id, model_version_id)."""
        from sqlalchemy.exc import IntegrityError

        repo = MagicMock(spec=ModelRepository)
        repo.add_build = AsyncMock(
            side_effect=IntegrityError(None, None, Exception("uq_build_per_version"))
        )

        from built.infrastructure.db.models import BuildORM

        ipfs = _make_ipfs()
        svc = ModelInteractionService(
            model_repo=repo,
            ipfs=ipfs,
            settings=_make_settings(),
            build_factory=BuildORM,
        )

        with pytest.raises(ValueError, match="already recorded a build"):
            await svc.record_build(
                builder_id="https://built.club/users/leo",
                model_version_id="https://built.club/users/leo/my-bracket/v/1",
                photo_cid=None,
                material=None,
                machine=None,
                notes=None,
            )
