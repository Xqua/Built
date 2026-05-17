import hashlib
import re
from typing import Protocol

from loguru import logger

from built.domain.federation.ports import IPFSPort
from built.infrastructure.db.models import ModelORM, ModelVersionORM, TagORM
from built.infrastructure.db.repositories.models import ModelRepository
from built.interface.schemas.base import AP_CONTEXT, APHashtag, APImage
from built.interface.schemas.models import (
    MainFile,
    ModelCreateRequest,
    ModelVersionAP,
    ModelVersionREST,
)


class _SettingsProtocol(Protocol):
    @property
    def base_url(self) -> str: ...


def _slugify(name: str) -> str:
    """Convert a model name to a URL-safe slug."""
    slug = re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")
    return slug or "model"


def _compute_content_hash(content: bytes) -> str:
    """Return sha256:<hex> content integrity string."""
    digest = hashlib.sha256(content).hexdigest()
    return f"sha256:{digest}"


class ModelPublishService:
    def __init__(
        self,
        model_repo: ModelRepository,
        ipfs: IPFSPort,
        settings: _SettingsProtocol,
    ) -> None:
        self._repo = model_repo
        self._ipfs = ipfs
        self._settings = settings

    def _model_url(self, username: str, slug: str) -> str:
        return f"{self._settings.base_url}/users/{username}/{slug}"

    def _version_url(self, username: str, slug: str, version_number: int) -> str:
        return f"{self._model_url(username, slug)}/v/{version_number}"

    async def create_model(
        self,
        author_id: str,
        request: ModelCreateRequest,
        file_content: bytes,
        media_type: str,
        filename: str,
        derived_from_url: str | None = None,
    ) -> tuple[ModelORM, ModelVersionORM]:
        """
        Create a new model with its first version.

        author_id is the full AP actor URI (e.g. https://built.club/users/leo).
        derived_from_url is set when creating a remix of another model.
        Caller is responsible for committing the session.
        """
        slug = _slugify(request.name)

        existing = await self._repo.get_by_author_slug(author_id, slug)
        if existing is not None:
            raise ValueError(f"Slug '{slug}' already taken by actor '{author_id}'")

        cid = await self._ipfs.add(file_content, filename)
        content_hash = _compute_content_hash(file_content)
        await self._ipfs.pin_add(cid)

        # Extract username from actor URI for URL construction.
        username = author_id.rstrip("/").rsplit("/", 1)[-1]
        model_url = self._model_url(username, slug)
        version_url = self._version_url(username, slug, 1)

        model = ModelORM(
            id=model_url,
            slug=slug,
            author_id=author_id,
            title=request.name,
            description=request.description,
            format=request.format,
            license=request.license,
        )
        model = await self._repo.create(model)

        version = ModelVersionORM(
            id=version_url,
            model_id=model.id,
            version_number=1,
            ipfs_cid=cid,
            content_hash=content_hash,
            file_size=len(file_content),
            media_type=media_type,
            thumbnail_cid=None,
            derived_from_url=derived_from_url,
            changelog=None,
        )
        version = await self._repo.create_version(version)

        for tag_name in request.tags:
            tag = TagORM(model_id=model.id, name=tag_name.lower().lstrip("#"))
            await self._repo.add_tag(tag)

        logger.info(
            "Model created",
            model_id=model.id,
            version_id=version.id,
            cid=cid,
            author_id=author_id,
        )
        return model, version

    async def publish_version(
        self,
        model_id: str,
        author_id: str,
        file_content: bytes,
        media_type: str,
        filename: str,
        changelog: str | None,
    ) -> ModelVersionORM:
        """
        Publish a new version of an existing model.

        Caller is responsible for committing the session.
        """
        model = await self._repo.get_by_id(model_id)
        if model is None:
            raise ValueError(f"Model '{model_id}' not found")
        if model.author_id != author_id:
            raise ValueError(f"Actor '{author_id}' is not the author of model '{model_id}'")

        version_number = await self._repo.get_next_version_number(model_id)

        cid = await self._ipfs.add(file_content, filename)
        content_hash = _compute_content_hash(file_content)
        await self._ipfs.pin_add(cid)

        username = author_id.rstrip("/").rsplit("/", 1)[-1]
        version_url = self._version_url(username, model.slug, version_number)

        version = ModelVersionORM(
            id=version_url,
            model_id=model_id,
            version_number=version_number,
            ipfs_cid=cid,
            content_hash=content_hash,
            file_size=len(file_content),
            media_type=media_type,
            thumbnail_cid=None,
            derived_from_url=None,
            changelog=changelog,
        )
        version = await self._repo.create_version(version)

        logger.info(
            "Model version published",
            model_id=model_id,
            version_id=version.id,
            version_number=version_number,
            cid=cid,
        )
        return version

    async def build_model_version_ap(
        self,
        model: ModelORM,
        version: ModelVersionORM,
        tags: list[str],
    ) -> ModelVersionAP:
        """Build AP JSON-LD representation of a model version."""
        base = self._settings.base_url
        username = model.author_id.rstrip("/").rsplit("/", 1)[-1]
        model_url = self._model_url(username, model.slug)
        actor_url = model.author_id

        main_file = MainFile(
            href=self._ipfs.ipfs_uri(version.ipfs_cid),
            mediaType=version.media_type,
            fileSize=version.file_size,
            contentHash=version.content_hash,
        )

        tag_objects = [
            APHashtag(
                name=f"#{t}",
                href=f"{base}/tags/{t.lower()}",
            )
            for t in tags
        ]

        # attachment uses the HTTPS gateway URL so Mastodon can render the thumbnail
        # inline without speaking the ipfs:// scheme.
        attachment: list[APImage] = []
        if version.thumbnail_cid is not None:
            gateway_thumb = self._ipfs.gateway_url_for(version.thumbnail_cid)
            attachment = [APImage(href=gateway_thumb, mediaType="image/png")]

        thumbnail: APImage | None = None
        if version.thumbnail_cid is not None:
            thumbnail = APImage(
                href=self._ipfs.ipfs_uri(version.thumbnail_cid),
                mediaType="image/png",
            )

        return ModelVersionAP(
            **{
                "@context": AP_CONTEXT,
                "id": version.id,
                "url": model_url,
                "name": model.title,
                "attributedTo": actor_url,
                "published": version.published_at,
                "to": ["https://www.w3.org/ns/activitystreams#Public"],
                "cc": [f"{actor_url}/followers"],
                "content": (
                    f"<p><strong>{model.title}</strong> · {model.format} · {model.license}</p>"
                    f"<p>{model.description}</p>"
                ),
                "summary": f"{model.title} · {model.format}",
                "license": model.license,
                "format": model.format,
                "version": version.version_number,
                "mainFile": main_file.model_dump(by_alias=True),
                "thumbnail": thumbnail,
                "mirrors": [],
                "parameters": None,
                "tag": [t.model_dump(by_alias=True) for t in tag_objects],
                "attachment": [a.model_dump(by_alias=True) for a in attachment],
                "derivedFrom": version.derived_from_url,
            }
        )

    async def delete_model(self, model_id: str, author_id: str) -> ModelORM:
        """
        Soft-delete a model by setting deleted_at.

        Raises ValueError if the model is not found or the caller is not the author.
        Caller is responsible for committing the session and emitting a Delete activity
        to followers after commit.
        """
        model = await self._repo.get_by_id(model_id)
        if model is None:
            raise ValueError(f"Model '{model_id}' not found")
        if model.author_id != author_id:
            raise ValueError(f"Actor '{author_id}' is not the author of model '{model_id}'")
        if model.deleted_at is not None:
            # Already deleted — idempotent.
            return model

        model = await self._repo.soft_delete(model)

        logger.info("Model soft-deleted", model_id=model_id, author_id=author_id)
        return model

    async def build_model_version_rest(
        self,
        model: ModelORM,
        version: ModelVersionORM,
        build_count: int,
        pin_count: int,
    ) -> ModelVersionREST:
        """Build REST JSON representation."""
        username = model.author_id.rstrip("/").rsplit("/", 1)[-1]
        model_url = self._model_url(username, model.slug)

        thumbnail_url: str | None = None
        if version.thumbnail_cid is not None:
            thumbnail_url = self._ipfs.gateway_url_for(version.thumbnail_cid)

        return ModelVersionREST(
            id=version.id,
            url=model_url,
            name=model.title,
            author=username,
            version=version.version_number,
            format=model.format,
            license=model.license,
            file_url=self._ipfs.gateway_url_for(version.ipfs_cid),
            file_size=version.file_size,
            content_hash=version.content_hash,
            thumbnail_url=thumbnail_url,
            build_count=build_count,
            pin_count=pin_count,
            remix_count=0,
            published_at=version.published_at,
            derived_from=version.derived_from_url,
        )
