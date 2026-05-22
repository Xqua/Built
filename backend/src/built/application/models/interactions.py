import uuid
from collections.abc import Callable
from typing import Protocol

from loguru import logger
from sqlalchemy.exc import IntegrityError

from built.domain.federation.ports import IPFSPort
from built.domain.models.ports import (
    ModelRepositoryPort,
    _BuildLike,
    _MirrorLike,
    _PinLike,
)


class _SettingsProtocol(Protocol):
    @property
    def base_url(self) -> str: ...  # pragma: no cover — unreachable: Protocol stub


class ModelInteractionService:
    def __init__(
        self,
        model_repo: ModelRepositoryPort,
        ipfs: IPFSPort,
        settings: _SettingsProtocol,
        build_factory: Callable[..., _BuildLike] | None = None,
        pin_factory: Callable[..., _PinLike] | None = None,
        mirror_factory: Callable[..., _MirrorLike] | None = None,
    ) -> None:
        self._repo = model_repo
        self._ipfs = ipfs
        self._settings = settings
        self._build_factory = build_factory
        self._pin_factory = pin_factory
        self._mirror_factory = mirror_factory

    def _activity_url(self, path: str) -> str:
        return f"{self._settings.base_url}/activities/{path}"

    async def record_build(
        self,
        builder_id: str,
        model_version_id: str,
        photo_cid: str | None,
        material: str | None,
        machine: str | None,
        notes: str | None,
        photo_cids: list[str] | None = None,
    ) -> _BuildLike:
        """
        Record a Built activity.

        Raises ValueError if the actor has already recorded a build for this version.
        Caller is responsible for committing the session.
        """
        if self._build_factory is None:
            raise RuntimeError("build_factory must be configured")

        activity_id = self._activity_url(str(uuid.uuid4()))
        build = self._build_factory(
            id=activity_id,
            builder_id=builder_id,
            model_version_id=model_version_id,
            photo_cid=photo_cid,
            photo_cids=photo_cids,
            material=material,
            machine=machine,
            notes=notes,
        )
        try:
            build = await self._repo.add_build(build)
        except IntegrityError as err:
            raise ValueError(
                f"Actor '{builder_id}' has already recorded a build for version "
                f"'{model_version_id}'"
            ) from err

        logger.info(
            "Build recorded",
            builder_id=builder_id,
            model_version_id=model_version_id,
            activity_id=activity_id,
        )
        return build

    async def pin_model(
        self,
        actor_id: str,
        model_version_id: str,
        activity_id: str,
        ipfs_cid: str,
    ) -> _PinLike:
        """
        Pin a model version.

        Triggers IPFS pin_add on the local node then persists the pin record.
        Raises ValueError if the actor has already pinned this version.
        Caller is responsible for committing the session.
        """
        if self._pin_factory is None:
            raise RuntimeError("pin_factory must be configured")

        pin = self._pin_factory(
            actor_id=actor_id,
            model_version_id=model_version_id,
            activity_id=activity_id,
        )
        try:
            pin = await self._repo.add_pin(pin)
        except IntegrityError as err:
            raise ValueError(
                f"Actor '{actor_id}' has already pinned version '{model_version_id}'"
            ) from err

        # Trigger actual IPFS pin after the DB record succeeds to keep them in sync.
        await self._ipfs.pin_add(ipfs_cid)

        logger.info(
            "Pin recorded",
            actor_id=actor_id,
            model_version_id=model_version_id,
            cid=ipfs_cid,
        )
        return pin

    async def record_mirror(
        self,
        model_version_id: str,
        instance_domain: str,
        gateway_url: str,
        cid: str,
    ) -> _MirrorLike:
        """
        Record that a remote instance holds a replica.

        Caller is responsible for committing the session.
        """
        if self._mirror_factory is None:
            raise RuntimeError("mirror_factory must be configured")

        mirror = self._mirror_factory(
            model_version_id=model_version_id,
            instance_domain=instance_domain,
            gateway_url=gateway_url,
            ipfs_cid=cid,
        )
        mirror = await self._repo.add_mirror(mirror)

        logger.info(
            "Mirror recorded",
            model_version_id=model_version_id,
            instance_domain=instance_domain,
            cid=cid,
        )
        return mirror
