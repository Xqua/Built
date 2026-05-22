"""RemixService — create a new model derived from an existing one."""

from loguru import logger

from built.application.models.publish import ModelPublishService
from built.domain.models.ports import ModelRepositoryPort, _ModelLike, _ModelVersionLike
from built.interface.schemas.models import ModelCreateRequest

# SPDX license identifiers that are copyleft (share-alike required).
# We warn — but do not block in v0.1 — when a remix uses a more permissive
# license than its copyleft parent.  License compliance is the author's
# responsibility; the platform records lineage and surfaces warnings.
_COPYLEFT_LICENSES = frozenset(
    [
        "GPL-2.0",
        "GPL-2.0-only",
        "GPL-2.0-or-later",
        "GPL-3.0",
        "GPL-3.0-only",
        "GPL-3.0-or-later",
        "AGPL-3.0",
        "AGPL-3.0-only",
        "AGPL-3.0-or-later",
        "LGPL-2.1",
        "LGPL-2.1-only",
        "LGPL-2.1-or-later",
        "LGPL-3.0",
        "LGPL-3.0-only",
        "LGPL-3.0-or-later",
        "EUPL-1.1",
        "EUPL-1.2",
        "MPL-2.0",
        "CC-BY-SA-4.0",
        "CC-BY-NC-SA-4.0",
        "OHL-S-2.0",
        "CERN-OHL-S-2.0",
        "CERN-OHL-W-2.0",
    ]
)


def _check_license_compatibility(parent_license: str, remix_license: str) -> str | None:
    """Return a warning string if the remix license may be incompatible, else None."""
    if parent_license in _COPYLEFT_LICENSES and remix_license not in _COPYLEFT_LICENSES:
        return (
            f"Parent model uses copyleft license '{parent_license}' "
            f"but remix uses '{remix_license}'. "
            "Verify your license choice satisfies the parent's share-alike requirement."
        )
    return None


class RemixService:
    """Create a new model that is derived from (remixes) an existing one."""

    def __init__(
        self,
        model_repo: ModelRepositoryPort,
        publish_service: ModelPublishService,
    ) -> None:
        self._repo = model_repo
        self._publish = publish_service

    async def create_remix(
        self,
        author_id: str,
        parent_model_url: str,
        request: ModelCreateRequest,
        file_content: bytes,
        media_type: str,
        filename: str,
        what_changed: str | None = None,
        hardware_parent: str | None = None,
        hardware_fork: str | None = None,
        attribution_thanks: str | None = None,
        visibility: str = "public",
    ) -> tuple[_ModelLike, _ModelVersionLike]:
        """
        Create a remix of an existing model.

        Steps:
        1. Look up parent model in local store; warn on copyleft license mismatch
           if found.  Remote parents cannot be checked locally — skip with a debug log.
        2. Delegate to publish_service.create_model(), passing parent_model_url as
           derived_from_url on the first version.
        3. Return (model, version) — caller commits and federates.
        """
        parent = await self._repo.get_by_id(parent_model_url)
        if parent is not None:
            warning = _check_license_compatibility(parent.license, request.license)
            if warning is not None:
                logger.warning(
                    "License compatibility warning on remix",
                    parent_model=parent_model_url,
                    parent_license=parent.license,
                    remix_license=request.license,
                    warning=warning,
                )
        else:
            # Parent may be on a remote instance — cannot verify license locally.
            logger.debug(
                "Parent model not found in local store — skipping license compatibility check",
                parent_model=parent_model_url,
            )

        # Pack remix-specific text fields into specs JSONB so we avoid
        # additional schema columns for v0.2.
        specs: dict[str, object] = {}
        if hardware_parent:
            specs["hardware_parent"] = hardware_parent
        if hardware_fork:
            specs["hardware_fork"] = hardware_fork
        if attribution_thanks:
            specs["attribution_thanks"] = attribution_thanks

        model, version = await self._publish.create_model(
            author_id=author_id,
            request=request,
            file_content=file_content,
            media_type=media_type,
            filename=filename,
            derived_from_url=parent_model_url,
            changelog=what_changed,
            specs=specs or None,
            visibility=visibility,
        )

        logger.info(
            "Remix created",
            model_id=model.id,
            version_id=version.id,
            parent_model=parent_model_url,
            author_id=author_id,
        )
        return model, version
