import html
import uuid
from datetime import UTC, datetime
from typing import Annotated, Any, Literal

from fastapi import APIRouter, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import JSONResponse
from loguru import logger

from built.application.federation.activities import (
    build_built_activity,
    build_create_activity,
    build_like_activity,
)
from built.interface.dependencies.actors import SettingsDep
from built.interface.dependencies.auth import CurrentActorDep, OptionalActorDep
from built.interface.dependencies.config import settings
from built.infrastructure.db.models import BookmarkORM, LikeORM, PinORM
from built.interface.dependencies.db import (
    ActorRepoDep,
    CommentRepoDep,
    DatabaseDep,
    ModelRepoDep,
    NotificationRepoDep,
)
from built.interface.dependencies.federation import FederationSendDep
from built.interface.dependencies.models import (
    KuboClientDep,
    ModelInteractionServiceDep,
    ModelPublishServiceDep,
    RemixServiceDep,
)
from built.interface.schemas.activities import BuiltActivity, BuiltRequest
from built.interface.schemas.base import AP_CONTEXT, OrderedCollection
from built.interface.schemas.models import (
    CommentItem,
    CommentsResponse,
    CreateCommentRequest,
    DraftsResponse,
    FilesResponse,
    LineageNode,
    LineageResponse,
    ModelCreateRequest,
    ModelFileItem,
    ModelVersionREST,
)

router = APIRouter(prefix="/users", tags=["models"])


def _base_url() -> str:
    return settings.base_url


async def _resolve_model_or_404(
    model_repo: Any,
    username: str,
    model_slug: str,
    actor_repo: Any = None,
) -> tuple[Any, Any]:
    """Resolve (model, author_actor) by (username, slug) across local + remote.

    Cross-instance write endpoints (Like/Pin/Boost/Built/Comment/Bookmark) must
    accept models whose author is a remote actor materialised as a shadow row
    via federation. We first try the legacy local-author lookup so existing
    behaviour (and existing tests' mocks) keep working, then fall back to the
    cross-author lookup that joins on ActorORM.username for federated models.
    """
    base = _base_url()
    local_actor_id = f"{base}/users/{username}"
    model = await model_repo.get_by_author_slug(local_actor_id, model_slug)
    if model is not None:
        author = None
        if actor_repo is not None:
            author = await actor_repo.get_by_id(local_actor_id)
        return model, author
    resolved = await model_repo.get_by_username_slug(username, model_slug)
    if resolved is None or not isinstance(resolved, tuple) or len(resolved) != 2:
        raise HTTPException(status_code=404, detail=f"Model '{model_slug}' not found")
    model2, author2 = resolved
    return model2, author2


def _select_media_type(accept_mode: str) -> str:
    return "application/activity+json" if accept_mode == "ap" else "application/json"


_RESPONSES_406: dict[int | str, dict[str, Any]] = {
    406: {
        "description": "Accept header cannot be satisfied",
        "content": {"application/problem+json": {}},
    },
}

_RESPONSES_401_406: dict[int | str, dict[str, Any]] = {
    401: {
        "description": "Session token absent or invalid",
        "content": {"application/problem+json": {}},
    },
    406: {
        "description": "Accept header cannot be satisfied",
        "content": {"application/problem+json": {}},
    },
    422: {
        "description": "Request body failed validation",
        "content": {"application/problem+json": {}},
    },
}

_RESPONSES_404: dict[int | str, dict[str, Any]] = {
    404: {
        "description": "Model or actor not found",
        "content": {"application/problem+json": {}},
    },
}


# ---------------------------------------------------------------------------
# Drafts — registered BEFORE /{username}/{model_slug} to avoid route shadowing
# ---------------------------------------------------------------------------


@router.get(
    "/{username}/drafts",
    response_model=DraftsResponse,
    status_code=200,
    summary="List draft models for an actor",
    tags=["models"],
    responses={
        403: {
            "description": "Cannot view another actor's drafts",
            "content": {"application/problem+json": {}},
        },
        **_RESPONSES_401_406,
    },
)
async def list_drafts(
    username: str,
    actor_repo: ActorRepoDep,
    model_repo: ModelRepoDep,
    publish_svc: ModelPublishServiceDep,
    current_actor_id: CurrentActorDep,
    cfg: SettingsDep,
) -> DraftsResponse:
    base = cfg.base_url
    actor_id = f"{base}/users/{username}"

    if current_actor_id != actor_id:
        raise HTTPException(status_code=403, detail="Cannot view another actor's drafts")

    actor = await actor_repo.get_by_id(actor_id)
    if actor is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found")

    draft_models = await model_repo.list_drafts_by_author(actor_id)

    drafts: list[ModelVersionREST] = []
    for draft_model in draft_models:
        version = await model_repo.get_latest_version(draft_model.id)
        if version is None:
            continue
        tags = await model_repo.get_tags(draft_model.id)
        rest = await publish_svc.build_model_version_rest(draft_model, version, 0, 0, tags)
        drafts.append(rest)

    return DraftsResponse(drafts=drafts)


@router.get(
    "/{username}/{model_slug}",
    response_model=None,
    status_code=200,
    summary="Get model at latest version",
    description=(
        "Returns the Model object at its latest published version. "
        "Includes a link to the versions collection. "
        "Returns full AP JSON-LD when Accept is application/activity+json; "
        "returns simplified REST JSON when Accept is application/json."
    ),
    tags=["models"],
    responses={
        200: {
            "description": "Model document (AP or REST)",
            "content": {
                "application/activity+json": {},
                "application/json": {},
            },
        },
        404: {
            "description": "Model not found",
            "content": {"application/problem+json": {}},
        },
        **_RESPONSES_406,
    },
)
async def get_model(
    username: str,
    model_slug: str,
    request: Request,
    actor_repo: ActorRepoDep,
    model_repo: ModelRepoDep,
    publish_svc: ModelPublishServiceDep,
    viewer_id: OptionalActorDep,
) -> JSONResponse:
    base = _base_url()
    actor_id = f"{base}/users/{username}"
    actor = await actor_repo.get_by_id(actor_id)
    if actor is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found")

    model = await model_repo.get_by_author_slug(actor_id, model_slug)
    if model is None:
        # M8.3: A future ModelSlugRedirectORM table would enable 301 redirects here
        # for renamed models. Deferred to v0.2 (migration 0011_slug_redirects).
        raise HTTPException(status_code=404, detail=f"Model '{model_slug}' not found")

    version = await model_repo.get_latest_version(model.id)
    if version is None:
        raise HTTPException(status_code=404, detail="Model has no published versions")

    tags = await model_repo.get_tags(model.id)
    accept_mode: str = request.state.accept_mode
    if accept_mode == "ap":
        result = await publish_svc.build_model_version_ap(model, version, tags)
        content = result.model_dump(by_alias=True, mode="json")
    else:
        build_count = await model_repo.get_build_count(version.id)
        pin_count = await model_repo.get_pin_count(version.id)
        like_count = await model_repo.get_like_count(model.id)
        liked_by_viewer: bool | None = None
        pinned_by_viewer: bool | None = None
        bookmarked_by_viewer: bool | None = None
        if viewer_id is not None:
            liked_by_viewer = await model_repo.viewer_liked(model.id, viewer_id)
            pinned_by_viewer = await model_repo.viewer_pinned(version.id, viewer_id)
            bookmarked_by_viewer = await model_repo.viewer_bookmarked(model.id, viewer_id)
        result_rest = await publish_svc.build_model_version_rest(
            model, version, build_count, pin_count, tags
        )
        result_rest.like_count = like_count
        result_rest.liked_by_viewer = liked_by_viewer
        result_rest.pinned_by_viewer = pinned_by_viewer
        result_rest.bookmarked_by_viewer = bookmarked_by_viewer
        content = result_rest.model_dump(by_alias=True, mode="json")
    return JSONResponse(content=content, media_type=_select_media_type(accept_mode))


@router.get(
    "/{username}/{model_slug}/v/{version}",
    response_model=None,
    status_code=200,
    summary="Get specific model version",
    description=(
        "Returns the immutable Model object at the specified version number. "
        "Version objects are stable and content-addressable — once published, "
        "a version's content never changes."
    ),
    tags=["models"],
    responses={
        200: {
            "description": "Versioned model document (AP or REST)",
            "content": {
                "application/activity+json": {},
                "application/json": {},
            },
        },
        404: {
            "description": "Model or version not found",
            "content": {"application/problem+json": {}},
        },
        **_RESPONSES_406,
    },
)
async def get_model_version(
    username: str,
    model_slug: str,
    version: int,
    request: Request,
    actor_repo: ActorRepoDep,
    model_repo: ModelRepoDep,
    publish_svc: ModelPublishServiceDep,
) -> JSONResponse:
    base = _base_url()
    actor_id = f"{base}/users/{username}"
    actor = await actor_repo.get_by_id(actor_id)
    if actor is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found")

    model = await model_repo.get_by_author_slug(actor_id, model_slug)
    if model is None:
        raise HTTPException(status_code=404, detail=f"Model '{model_slug}' not found")

    version_orm = await model_repo.get_version(model.id, version)
    if version_orm is None:
        raise HTTPException(status_code=404, detail=f"Version {version} not found")

    tags = await model_repo.get_tags(model.id)
    accept_mode: str = request.state.accept_mode
    if accept_mode == "ap":
        result = await publish_svc.build_model_version_ap(model, version_orm, tags)
        content = result.model_dump(by_alias=True, mode="json")
    else:
        build_count = await model_repo.get_build_count(version_orm.id)
        pin_count = await model_repo.get_pin_count(version_orm.id)
        result_rest = await publish_svc.build_model_version_rest(
            model, version_orm, build_count, pin_count, tags
        )
        content = result_rest.model_dump(by_alias=True, mode="json")
    return JSONResponse(content=content, media_type=_select_media_type(accept_mode))


@router.get(
    "/{username}/{model_slug}/versions",
    response_model=None,
    status_code=200,
    summary="List model versions",
    description=(
        "Returns a paginated OrderedCollection of all published versions for this model, "
        "newest first. Each item is a versioned Model object URI."
    ),
    tags=["models"],
    responses={
        200: {
            "description": "OrderedCollection of version URIs",
            "content": {
                "application/activity+json": {},
                "application/json": {},
            },
        },
        404: {
            "description": "Model not found",
            "content": {"application/problem+json": {}},
        },
        **_RESPONSES_406,
    },
)
async def get_model_versions(
    username: str,
    model_slug: str,
    request: Request,
    actor_repo: ActorRepoDep,
    model_repo: ModelRepoDep,
) -> JSONResponse:
    base = _base_url()
    actor_id = f"{base}/users/{username}"
    actor = await actor_repo.get_by_id(actor_id)
    if actor is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found")

    model = await model_repo.get_by_author_slug(actor_id, model_slug)
    if model is None:
        raise HTTPException(status_code=404, detail=f"Model '{model_slug}' not found")

    versions = await model_repo.list_versions(model.id)
    url = f"{base}/users/{username}/{model_slug}/versions"
    items = [f"{base}/users/{username}/{model_slug}/v/{v.version_number}" for v in versions]
    content = OrderedCollection(
        **{
            "@context": AP_CONTEXT,
            "id": url,
            "totalItems": len(items),
            "orderedItems": items,
        }
    ).model_dump(by_alias=True)
    accept_mode: str = request.state.accept_mode
    return JSONResponse(content=content, media_type=_select_media_type(accept_mode))


@router.get(
    "/{username}/{model_slug}/builds",
    response_model=None,
    status_code=200,
    summary="List builds for a model",
    tags=["models"],
    responses={**_RESPONSES_404, **_RESPONSES_406},
)
async def list_model_builds(
    username: str,
    model_slug: str,
    actor_repo: ActorRepoDep,
    model_repo: ModelRepoDep,
    cfg: SettingsDep,
) -> JSONResponse:
    base = cfg.base_url
    actor_id = f"{base}/users/{username}"
    actor = await actor_repo.get_by_id(actor_id)
    if actor is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found")

    model = await model_repo.get_by_author_slug(actor_id, model_slug)
    if model is None:
        raise HTTPException(status_code=404, detail=f"Model '{model_slug}' not found")

    version = await model_repo.get_latest_version(model.id)
    if version is None:
        return JSONResponse(content={"builds": [], "total": 0})

    builds = await model_repo.get_builds_for_version(version.id)

    return JSONResponse(
        content={
            "total": len(builds),
            "builds": [
                {
                    "id": b.id,
                    "builder_id": b.builder_id,
                    "builder_username": b.builder_id.rstrip("/").rsplit("/", 1)[-1],
                    "material": b.material,
                    "machine": b.machine,
                    "notes": b.notes,
                    "photo_url": f"{base}/ipfs/{b.photo_cid}" if b.photo_cid else None,
                    "photo_urls": [f"{base}/ipfs/{c}" for c in (list(b.photo_cids or []) or ([b.photo_cid] if b.photo_cid else []))],
                    "created_at": b.created_at.isoformat(),
                }
                for b in builds
            ],
        }
    )


@router.post(
    "/{username}/models",
    response_model=ModelVersionREST,
    status_code=201,
    summary="Create a new model",
    description=(
        "Create a new model under the authenticated actor's namespace. "
        "Reserves the slug, stores metadata, uploads the file to IPFS, and "
        "emits a Create activity to the actor's followers. "
        "Session authentication required (Bearer token)."
    ),
    tags=["models"],
    responses={
        201: {"description": "Model created successfully"},
        409: {
            "description": "Model slug already taken by this actor",
            "content": {"application/problem+json": {}},
        },
        **_RESPONSES_401_406,
    },
)
async def create_model(  # noqa: PLR0913
    username: str,
    publish_svc: ModelPublishServiceDep,
    actor_repo: ActorRepoDep,
    model_repo: ModelRepoDep,
    db: DatabaseDep,
    current_actor_id: CurrentActorDep,
    federation_send: FederationSendDep,
    kubo: KuboClientDep,
    name: Annotated[str, Form(description="Model name")],
    description: Annotated[str, Form(description="Model description")] = "",
    license: Annotated[str, Form(description="SPDX license identifier")] = "CC-BY-SA-4.0",
    format: Annotated[str, Form(description="File format")] = "FCStd",
    tags: Annotated[str, Form(description="Comma-separated tags")] = "",
    parametric: Annotated[bool, Form(description="Whether the model is parametric")] = False,
    status: Annotated[Literal["draft", "published"], Form(description="Model status: draft or published")] = "published",
    specs: Annotated[str | None, Form(description="JSON-encoded geometry/editorial specs")] = None,
    slug: Annotated[
        str | None,
        Form(
            description=(
                "Optional URL slug override. When omitted, derived from `name`. "
                "Must be lowercase alphanumerics and hyphens."
            )
        ),
    ] = None,
    file: Annotated[UploadFile | None, File(description="Model file")] = None,
    thumbnail: Annotated[UploadFile | None, File(description="Optional thumbnail PNG")] = None,
) -> ModelVersionREST:
    # M8.3 Slug immutability: the slug is derived from `name` at creation time by
    # _slugify() in the publish service and cannot be changed via this endpoint.
    # No rename endpoint exists in v0.1. Renames require a new URI + 301 redirect,
    # which needs a ModelSlugRedirectORM table (deferred to v0.2).
    base = _base_url()
    actor_id = f"{base}/users/{username}"

    if current_actor_id != actor_id:
        raise HTTPException(status_code=403, detail="Cannot publish to another actor's namespace")

    actor_orm = await actor_repo.get_by_id(actor_id)
    if actor_orm is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found")

    tag_list = [t.strip() for t in tags.split(",") if t.strip()] if tags else []
    body = ModelCreateRequest(
        name=name,
        description=description,
        license=license,
        format=format,
        tags=tag_list,
        is_parametric=parametric,
    )

    file_content = b""
    media_type = "application/octet-stream"
    filename = "model.bin"
    if file is not None:
        file_content = await file.read()
        media_type = file.content_type or media_type
        filename = file.filename or filename

    # Upload thumbnail to IPFS if provided.
    thumbnail_cid: str | None = None
    if thumbnail is not None:
        thumb_bytes = await thumbnail.read()
        if thumb_bytes:
            thumbnail_cid = await kubo.add(thumb_bytes, "thumbnail.png")
            await kubo.pin_add(thumbnail_cid)

    import json as _json  # noqa: PLC0415
    parsed_specs: dict[str, object] | None = None
    if specs:
        try:
            parsed_specs = _json.loads(specs)
        except Exception:
            parsed_specs = None

    try:
        model, version = await publish_svc.create_model(
            author_id=actor_id,
            request=body,
            file_content=file_content,
            media_type=media_type,
            filename=filename,
            thumbnail_cid=thumbnail_cid,
            status=status,
            specs=parsed_specs,
            slug_override=slug,
        )
    except ValueError as exc:
        msg = str(exc)
        if "already taken" in msg:
            raise HTTPException(status_code=409, detail=msg) from exc
        raise HTTPException(status_code=422, detail=msg) from exc

    await db.commit()

    # Only federate when published — drafts are not announced.
    if status == "published":
        try:
            tag_list_saved = await model_repo.get_tags(model.id)
            version_ap = await publish_svc.build_model_version_ap(model, version, tag_list_saved)
            version_ap_dict = version_ap.model_dump(by_alias=True, mode="json")
            activity_id = f"{version.id}#create"
            activity_json = build_create_activity(
                actor_id=actor_orm.id,
                actor_followers_url=actor_orm.followers_url,
                model_version_ap=version_ap_dict,
                instance_domain=settings.instance_domain,
                activity_id=activity_id,
            )
            await federation_send.deliver_to_followers(db, activity_json, actor_orm)
            await db.commit()
        except Exception:
            logger.exception(
                "Failed to deliver Create activity after model publish — model was saved",
                model_id=model.id,
            )

    return await publish_svc.build_model_version_rest(model, version, 0, 0, tag_list)


@router.post(
    "/{username}/{model_slug}/versions",
    response_model=ModelVersionREST,
    status_code=201,
    summary="Publish a new model version",
    description=(
        "Publish a new version of an existing model. "
        "The model slug must already exist under this actor's namespace. "
        "Multipart body: model file plus optional changelog metadata. "
        "Increments the version counter, stores the file on IPFS, and emits "
        "an AP Update activity to the actor's followers and all pinners."
    ),
    tags=["models"],
    responses={
        201: {"description": "New version published"},
        404: {
            "description": "Model not found",
            "content": {"application/problem+json": {}},
        },
        **_RESPONSES_401_406,
    },
)
async def create_model_version(
    username: str,
    model_slug: str,
    publish_svc: ModelPublishServiceDep,
    actor_repo: ActorRepoDep,
    model_repo: ModelRepoDep,
    db: DatabaseDep,
    current_actor_id: CurrentActorDep,
    changelog: Annotated[str | None, Form(description="Version changelog")] = None,
    file: Annotated[UploadFile | None, File(description="Model file to upload")] = None,
) -> ModelVersionREST:
    base = _base_url()
    actor_id = f"{base}/users/{username}"

    if current_actor_id != actor_id:
        raise HTTPException(status_code=403, detail="Cannot publish to another actor's namespace")

    actor = await actor_repo.get_by_id(actor_id)
    if actor is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found")

    model = await model_repo.get_by_author_slug(actor_id, model_slug)
    if model is None:
        raise HTTPException(status_code=404, detail=f"Model '{model_slug}' not found")

    file_content: bytes = b""
    media_type_str = "application/octet-stream"
    filename = "model.bin"
    if file is not None:
        file_content = await file.read()
        media_type_str = file.content_type or "application/octet-stream"
        filename = file.filename or "model.bin"

    try:
        version = await publish_svc.publish_version(
            model_id=model.id,
            author_id=actor_id,
            file_content=file_content,
            media_type=media_type_str,
            filename=filename,
            changelog=changelog,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc

    await db.commit()

    tags_saved = await model_repo.get_tags(model.id)
    return await publish_svc.build_model_version_rest(model, version, 0, 0, tags_saved)


@router.post(
    "/{username}/{model_slug}/built",
    response_model=None,
    status_code=202,
    summary="Submit a Built activity",
    description=(
        "Submit a Built activity recording a physical realisation of a model. "
        "Body accepts either a simple REST request (material, machine, notes, photo_cid) "
        "or a full ActivityPub BuiltActivity envelope. "
        "Federates the activity to the model author's followers and the builder's followers. "
        "Session authentication required."
    ),
    tags=["models"],
    responses={
        202: {"description": "Built activity accepted for processing"},
        404: {
            "description": "Model not found",
            "content": {"application/problem+json": {}},
        },
        **_RESPONSES_401_406,
    },
)
async def post_built(
    username: str,
    model_slug: str,
    body: BuiltRequest | BuiltActivity,
    interaction_svc: ModelInteractionServiceDep,
    actor_repo: ActorRepoDep,
    model_repo: ModelRepoDep,
    db: DatabaseDep,
    current_actor_id: CurrentActorDep,
    federation_send: FederationSendDep,
    notif_repo: NotificationRepoDep,
) -> JSONResponse:
    base = _base_url()
    model, _author = await _resolve_model_or_404(model_repo, username, model_slug)

    version = await model_repo.get_latest_version(model.id)
    if version is None:
        raise HTTPException(status_code=404, detail="Model has no published versions")

    # Normalise fields across both request shapes.
    photo_cid: str | None = None
    photo_cids: list[str] = []
    if isinstance(body, BuiltActivity):
        if body.photo is not None:
            href = body.photo.href
            if href.startswith("ipfs://"):
                photo_cid = href.removeprefix("ipfs://")
                photo_cids = [photo_cid]
        material = body.material
        machine = body.machine
        notes = body.notes
    else:
        photo_cids = [c for c in (body.photo_cids or []) if c]
        photo_cid = photo_cids[0] if photo_cids else body.photo_cid
        material = body.material
        machine = body.machine
        notes = body.notes

    try:
        await interaction_svc.record_build(
            builder_id=current_actor_id,
            model_version_id=version.id,
            photo_cid=photo_cid,
            photo_cids=photo_cids or None,
            material=material,
            machine=machine,
            notes=notes,
        )
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc

    # Notify the model author (best-effort — failure must not abort the build).
    try:
        await notif_repo.create(
            db,
            recipient_actor_id=model.author_id,
            type="build",
            from_actor_id=current_actor_id,
            object_url=version.id,
        )
    except Exception:
        logger.exception(
            "Failed to write build notification — build was saved",
            model_id=model.id,
        )

    await db.commit()

    # Federate the Built activity to the builder's followers. Best-effort.
    try:
        builder_orm = await actor_repo.get_by_id(current_actor_id)
        if builder_orm is not None and builder_orm.private_key_pem is not None:
            import uuid as _uuid  # noqa: PLC0415

            built_activity_id = f"{base}/activities/built/{_uuid.uuid4()}"
            # Use the model's canonical URL (model.id) so cross-instance Builds
            # reference the remote-authored model's true URI rather than a
            # locally-constructed path.
            model_url = model.id
            built_json = build_built_activity(
                builder_id=current_actor_id,
                builder_followers_url=builder_orm.followers_url,
                model_url=model_url,
                activity_id=built_activity_id,
                instance_domain=settings.instance_domain,
                base_url=base,
                photo_cid=photo_cid,
                material=material,
                machine=machine,
                notes=notes,
            )
            await federation_send.deliver_to_followers(db, built_json, builder_orm)
            await db.commit()
    except Exception:
        logger.exception(
            "Failed to deliver Built activity to followers — build was saved",
            model_id=model.id,
        )

    return JSONResponse(
        content={"status": "accepted"},
        status_code=202,
        media_type="application/json",
    )


@router.post(
    "/{username}/{model_slug}/pin",
    response_model=None,
    status_code=202,
    summary="Pin a model",
    description=(
        "Pin a model to this instance's IPFS node. "
        "Triggers an IPFS pin of the model's CID and emits a Pin activity "
        "(federated as a Like activity for Mastodon compatibility). "
        "Session authentication required."
    ),
    tags=["models"],
    responses={
        202: {"description": "Pin request accepted for processing"},
        404: {
            "description": "Model not found",
            "content": {"application/problem+json": {}},
        },
        **_RESPONSES_401_406,
    },
)
async def post_pin(
    username: str,
    model_slug: str,
    interaction_svc: ModelInteractionServiceDep,
    actor_repo: ActorRepoDep,
    model_repo: ModelRepoDep,
    federation_send: FederationSendDep,
    db: DatabaseDep,
    current_actor_id: CurrentActorDep,
    notif_repo: NotificationRepoDep,
) -> JSONResponse:
    base = _base_url()
    model, actor = await _resolve_model_or_404(model_repo, username, model_slug, actor_repo)
    actor_id = actor.id if actor is not None else model.author_id

    version = await model_repo.get_latest_version(model.id)
    if version is None:
        raise HTTPException(status_code=404, detail="Model has no published versions")

    import uuid as _uuid  # noqa: PLC0415

    activity_id = f"{base}/activities/pin/{_uuid.uuid4()}"
    try:
        await interaction_svc.pin_model(
            actor_id=current_actor_id,
            model_version_id=version.id,
            activity_id=activity_id,
            ipfs_cid=version.ipfs_cid,
        )
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc

    # Notify the model author (best-effort — failure must not abort the pin).
    try:
        await notif_repo.create(
            db,
            recipient_actor_id=model.author_id,
            type="pin",
            from_actor_id=current_actor_id,
            object_url=version.id,
        )
    except Exception:
        logger.exception(
            "Failed to write pin notification — pin was saved",
            model_id=model.id,
        )

    await db.commit()

    # Federate the pin as a Like activity — Mastodon renders Like as a favourite.
    # Spec §8: Pin MUST be federated as Like. Best-effort.
    try:
        pinner_orm_like = await actor_repo.get_by_id(current_actor_id)
        if pinner_orm_like is not None and pinner_orm_like.private_key_pem is not None:
            like_activity_id = f"{base}/activities/like/{_uuid.uuid4()}"
            like_json = build_like_activity(
                actor_id=current_actor_id,
                actor_followers_url=pinner_orm_like.followers_url,
                object_uri=version.id,
                activity_id=like_activity_id,
            )
            await federation_send.deliver_to_followers(db, like_json, pinner_orm_like)
            await db.commit()
    except Exception:
        logger.exception(
            "Failed to deliver Like activity after pin — pin was saved",
            model_id=model.id,
        )

    # Emit a Mirror activity to the model author's inbox so they know this instance
    # holds a replica. Best-effort — failure does not roll back the pin.
    try:
        import json as _json  # noqa: PLC0415

        mirror_activity = {
            "@context": [
                "https://www.w3.org/ns/activitystreams",
                f"https://{settings.instance_domain}/ns/v1",
            ],
            "type": ["Activity", "Mirror"],
            "id": f"{base}/activities/mirror/{_uuid.uuid4()}",
            "actor": current_actor_id,
            "object": version.id,
            "cid": version.ipfs_cid,
            "gateway": f"{settings.kubo_gateway_url}/ipfs/{version.ipfs_cid}",
            "to": [actor_id],
        }
        pinner_orm = await actor_repo.get_by_id(current_actor_id)
        if pinner_orm is not None and pinner_orm.private_key_pem is not None:
            author_for_inbox = actor if actor is not None else await actor_repo.get_by_id(model.author_id)
            author_inbox = author_for_inbox.inbox_url if author_for_inbox is not None else f"{model.author_id}/inbox"
            await federation_send.deliver_to_inbox(
                session=db,
                activity_json=_json.dumps(mirror_activity),
                target_inbox=author_inbox,
                actor_orm=pinner_orm,
            )
            await db.commit()
    except Exception:
        logger.exception(
            "Failed to deliver Mirror activity after pin — pin was saved",
            model_id=model.id,
        )

    return JSONResponse(
        content={"status": "accepted", "activity_id": activity_id},
        status_code=202,
        media_type="application/json",
    )


@router.delete(
    "/{username}/{model_slug}/pin",
    response_model=None,
    status_code=200,
    summary="Unpin a model",
    description=(
        "Remove this actor's pin from the model. Idempotent — returns 200 even "
        "if no pin existed. Session authentication required."
    ),
    tags=["models"],
    responses={
        200: {"description": "Pin removed (or no pin existed)"},
        404: {
            "description": "Model not found",
            "content": {"application/problem+json": {}},
        },
        **_RESPONSES_401_406,
    },
)
async def unpin_model(
    username: str,
    model_slug: str,
    actor_repo: ActorRepoDep,
    model_repo: ModelRepoDep,
    db: DatabaseDep,
    current_actor_id: CurrentActorDep,
) -> JSONResponse:
    model, _author = await _resolve_model_or_404(model_repo, username, model_slug)

    version = await model_repo.get_latest_version(model.id)
    if version is None:
        raise HTTPException(status_code=404, detail="Model has no published versions")

    from sqlalchemy import delete as _delete_pin  # noqa: PLC0415

    await db.execute(
        _delete_pin(PinORM).where(
            PinORM.actor_id == current_actor_id,
            PinORM.model_version_id == version.id,
        )
    )
    await db.commit()

    return JSONResponse(
        content={"status": "unpinned"},
        status_code=200,
        media_type="application/json",
    )


@router.post(
    "/{username}/{model_slug}/remix",
    response_model=ModelVersionREST,
    status_code=201,
    summary="Remix a model",
    description=(
        "Create a new model derived from the specified model. "
        "Sets derivedFrom to the source model's AP URI. "
        "Returns the new model version with derived_from populated. "
        "Multipart body: model file plus metadata. "
        "Session authentication required."
    ),
    tags=["models"],
    responses={
        201: {"description": "Remix created"},
        404: {
            "description": "Source model not found",
            "content": {"application/problem+json": {}},
        },
        **_RESPONSES_401_406,
    },
)
async def post_remix(
    username: str,
    model_slug: str,
    remix_svc: RemixServiceDep,
    publish_svc: ModelPublishServiceDep,
    actor_repo: ActorRepoDep,
    model_repo: ModelRepoDep,
    federation_send: FederationSendDep,
    db: DatabaseDep,
    name: Annotated[str, Form(description="Remix model name")],
    description: Annotated[str, Form(description="Remix model description")] = "",
    license: Annotated[str, Form(description="SPDX license identifier")] = "CC-BY-SA-4.0",
    format: Annotated[str, Form(description="File format")] = "FCStd",
    tags: Annotated[str, Form(description="Comma-separated tags")] = "",
    what_changed: Annotated[
        str, Form(description="Plain-text description of what differs from parent")
    ] = "",
    hardware_parent: Annotated[
        str, Form(description="Parent hardware list (free text, one item per line)")
    ] = "",
    hardware_fork: Annotated[
        str, Form(description="Fork hardware list (free text, one item per line)")
    ] = "",
    attribution_thanks: Annotated[
        str, Form(description="Optional thank-you note for the parent author")
    ] = "",
    visibility: Annotated[
        str, Form(description="Visibility: public | unlisted | followers")
    ] = "public",
    file: Annotated[UploadFile | None, File(description="Remix model file")] = None,
) -> ModelVersionREST:
    base = _base_url()
    parent_model_url = f"{base}/users/{username}/{model_slug}"

    if visibility not in ("public", "unlisted", "followers"):
        raise HTTPException(
            status_code=422,
            detail=f"visibility must be public|unlisted|followers, got '{visibility}'",
        )

    # Resolve the author from the path username — the actor must exist locally.
    actor_id = f"{base}/users/{username}"
    actor_orm = await actor_repo.get_by_id(actor_id)
    if actor_orm is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found")

    tag_list = [t.strip() for t in tags.split(",") if t.strip()] if tags else []
    body = ModelCreateRequest(
        name=name, description=description, license=license, format=format, tags=tag_list
    )

    file_content: bytes = b""
    media_type_str = "application/octet-stream"
    filename = "remix.bin"
    if file is not None:
        file_content = await file.read()
        media_type_str = file.content_type or "application/octet-stream"
        filename = file.filename or "remix.bin"

    try:
        model, version = await remix_svc.create_remix(
            author_id=actor_id,
            parent_model_url=parent_model_url,
            request=body,
            file_content=file_content,
            media_type=media_type_str,
            filename=filename,
            what_changed=what_changed or None,
            hardware_parent=hardware_parent or None,
            hardware_fork=hardware_fork or None,
            attribution_thanks=attribution_thanks or None,
            visibility=visibility,
        )
    except ValueError as exc:
        msg = str(exc)
        if "already taken" in msg:
            raise HTTPException(status_code=409, detail=msg) from exc
        raise HTTPException(status_code=422, detail=msg) from exc

    await db.commit()

    # Emit Create activity to followers after commit.
    try:
        model_tags = await model_repo.get_tags(model.id)
        version_ap = await publish_svc.build_model_version_ap(model, version, model_tags)
        version_ap_dict = version_ap.model_dump(by_alias=True, mode="json")
        activity_id = f"{version.id}#create"
        activity_json = build_create_activity(
            actor_id=actor_orm.id,
            actor_followers_url=actor_orm.followers_url,
            model_version_ap=version_ap_dict,
            instance_domain=settings.instance_domain,
            activity_id=activity_id,
        )
        await federation_send.deliver_to_followers(db, activity_json, actor_orm)
        await db.commit()
    except Exception:
        logger.exception(
            "Failed to deliver Create activity after remix — model was saved",
            model_id=model.id,
        )

    return await publish_svc.build_model_version_rest(model, version, 0, 0, tag_list)


# ---------------------------------------------------------------------------
# Comments
# ---------------------------------------------------------------------------


def _markdown_to_html(text: str) -> str:
    """Convert Markdown to HTML.

    Basic implementation using stdlib only — mistune is not a project dependency.
    Each double-newline-separated block becomes a <p> element.
    """
    paragraphs = text.split("\n\n")
    parts = [f"<p>{html.escape(p.strip())}</p>" for p in paragraphs if p.strip()]
    return "".join(parts) or f"<p>{html.escape(text)}</p>"


@router.get(
    "/{username}/{model_slug}/comments",
    response_model=CommentsResponse,
    status_code=200,
    summary="List comments for a model",
    tags=["models"],
    responses={**_RESPONSES_404, **_RESPONSES_406},
)
async def list_comments(
    username: str,
    model_slug: str,
    actor_repo: ActorRepoDep,
    model_repo: ModelRepoDep,
    comment_repo: CommentRepoDep,
    db: DatabaseDep,
    page_size: Annotated[int, Query(ge=1, le=100)] = 30,
    cursor: str | None = None,
) -> CommentsResponse:
    base = _base_url()
    actor_id = f"{base}/users/{username}"

    actor = await actor_repo.get_by_id(actor_id)
    if actor is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found")

    model = await model_repo.get_by_author_slug(actor_id, model_slug)
    if model is None:
        raise HTTPException(status_code=404, detail=f"Model '{model_slug}' not found")

    rows, total, next_cursor = await comment_repo.list_for_model(
        db, model.id, page_size=page_size, cursor=cursor
    )

    items = [
        CommentItem(
            id=comment.id,
            author_username=actor_orm.username,
            author_display_name=actor_orm.display_name,
            author_avatar_url=actor_orm.avatar_url,
            content_html=comment.content_html,
            in_reply_to_id=comment.in_reply_to_comment_id,
            published_at=comment.published_at,
            is_remote=not actor_orm.is_local,
        )
        for comment, actor_orm in rows
    ]
    return CommentsResponse(comments=items, total=total, next_cursor=next_cursor)


@router.post(
    "/{username}/{model_slug}/comments",
    response_model=CommentItem,
    status_code=201,
    summary="Post a comment on a model",
    tags=["models"],
    responses={**_RESPONSES_401_406, **_RESPONSES_404},
)
async def create_comment(
    username: str,
    model_slug: str,
    body: CreateCommentRequest,
    actor_repo: ActorRepoDep,
    model_repo: ModelRepoDep,
    comment_repo: CommentRepoDep,
    notif_repo: NotificationRepoDep,
    federation_send: FederationSendDep,
    db: DatabaseDep,
    current_actor_id: CurrentActorDep,
) -> CommentItem:
    base = _base_url()
    model, _author_orm = await _resolve_model_or_404(model_repo, username, model_slug, actor_repo)

    commenter_orm = await actor_repo.get_by_id(current_actor_id)
    if commenter_orm is None:
        raise HTTPException(status_code=404, detail="Authenticated actor not found")

    content_html = _markdown_to_html(body.content)
    note_id = f"{base}/objects/{uuid.uuid4()}"
    published_at = datetime.now(UTC)

    comment = await comment_repo.create(
        db,
        id=note_id,
        object_uri=model.id,
        object_type="model",
        author_id=current_actor_id,
        content_html=content_html,
        in_reply_to_comment_id=body.in_reply_to_id,
        published_at=published_at,
    )

    # Notify model author. Best-effort.
    try:
        await notif_repo.create(
            db,
            recipient_actor_id=model.author_id,
            type="comment",
            from_actor_id=current_actor_id,
            object_url=note_id,
        )
    except Exception:
        logger.exception(
            "Failed to write comment notification — comment was saved",
            model_id=model.id,
        )

    await db.commit()

    # Emit Create(Note) AP activity. Best-effort.
    if commenter_orm.private_key_pem is not None:
        try:
            import json as _json  # noqa: PLC0415

            in_reply_to_uri: str = (
                body.in_reply_to_id if body.in_reply_to_id is not None else model.id
            )

            note_activity: dict[str, object] = {
                "@context": [
                    "https://www.w3.org/ns/activitystreams",
                    f"https://{settings.instance_domain}/ns/v1",
                ],
                "type": "Create",
                "id": f"{note_id}#create",
                "actor": current_actor_id,
                "published": published_at.isoformat(),
                "to": ["https://www.w3.org/ns/activitystreams#Public"],
                "cc": [commenter_orm.followers_url],
                "object": {
                    "type": "Note",
                    "id": note_id,
                    "attributedTo": current_actor_id,
                    "content": content_html,
                    "inReplyTo": in_reply_to_uri,
                    "published": published_at.isoformat(),
                    "to": ["https://www.w3.org/ns/activitystreams#Public"],
                    "cc": [commenter_orm.followers_url],
                    "tag": [],
                    "attachment": [],
                },
            }
            await federation_send.deliver_to_followers(
                db, _json.dumps(note_activity), commenter_orm
            )
            await db.commit()
        except Exception:
            logger.exception(
                "Failed to federate comment — comment was saved",
                comment_id=note_id,
            )

    return CommentItem(
        id=comment.id,
        author_username=commenter_orm.username,
        author_display_name=commenter_orm.display_name,
        author_avatar_url=commenter_orm.avatar_url,
        content_html=comment.content_html,
        in_reply_to_id=comment.in_reply_to_comment_id,
        published_at=comment.published_at,
        is_remote=not commenter_orm.is_local,
    )


# ---------------------------------------------------------------------------
# Replies collection (AP sub-URI for comment threads on any object)
# ---------------------------------------------------------------------------


@router.get(
    "/{username}/{model_slug}/replies",
    response_model=CommentsResponse,
    status_code=200,
    summary="Get replies collection for a model (AP replies sub-URI)",
    tags=["models"],
    responses={**_RESPONSES_404, **_RESPONSES_406},
)
async def list_model_replies(
    username: str,
    model_slug: str,
    actor_repo: ActorRepoDep,
    model_repo: ModelRepoDep,
    comment_repo: CommentRepoDep,
    db: DatabaseDep,
    page_size: Annotated[int, Query(ge=1, le=100)] = 30,
    cursor: str | None = None,
) -> CommentsResponse:
    """Replies collection at /users/{u}/{slug}/replies (spec Appendix A)."""
    base = _base_url()
    actor_id = f"{base}/users/{username}"

    actor = await actor_repo.get_by_id(actor_id)
    if actor is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found")

    model = await model_repo.get_by_author_slug(actor_id, model_slug)
    if model is None:
        raise HTTPException(status_code=404, detail=f"Model '{model_slug}' not found")

    rows, total, next_cursor = await comment_repo.list_for_object(
        db, model.id, page_size=page_size, cursor=cursor
    )

    items = [
        CommentItem(
            id=comment.id,
            author_username=actor_orm.username,
            author_display_name=actor_orm.display_name,
            author_avatar_url=actor_orm.avatar_url,
            content_html=comment.content_html,
            in_reply_to_id=comment.in_reply_to_comment_id,
            published_at=comment.published_at,
            is_remote=not actor_orm.is_local,
        )
        for comment, actor_orm in rows
    ]
    return CommentsResponse(comments=items, total=total, next_cursor=next_cursor)


# ---------------------------------------------------------------------------
# Lineage
# ---------------------------------------------------------------------------


@router.get(
    "/{username}/{model_slug}/lineage",
    response_model=LineageResponse,
    status_code=200,
    summary="Get model lineage (ancestors and descendants)",
    tags=["models"],
    responses={**_RESPONSES_404, **_RESPONSES_406},
)
async def get_model_lineage(
    username: str,
    model_slug: str,
    actor_repo: ActorRepoDep,
    model_repo: ModelRepoDep,
    cfg: SettingsDep,
) -> LineageResponse:
    base = cfg.base_url
    actor_id = f"{base}/users/{username}"

    actor = await actor_repo.get_by_id(actor_id)
    if actor is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found")

    model = await model_repo.get_by_author_slug(actor_id, model_slug)
    if model is None:
        raise HTTPException(status_code=404, detail=f"Model '{model_slug}' not found")

    latest_version = await model_repo.get_latest_version(model.id)

    # ------------------------------------------------------------------
    # Ancestors: walk up derived_from_url chain, depth-limited to 5.
    # ------------------------------------------------------------------
    import re as _re  # noqa: PLC0415

    ancestors: list[LineageNode] = []
    current_derived_from = latest_version.derived_from_url if latest_version else None
    depth = 0
    max_depth = 5

    while current_derived_from is not None and depth < max_depth:
        model_uri = _re.sub(r"/v/\d+$", "", current_derived_from.rstrip("/"))

        row = await model_repo.get_lineage_parent_with_details(current_derived_from)
        if row is not None:
            anc_version, anc_model, anc_actor = row
            thumb_url: str | None = None
            if anc_version.thumbnail_cid is not None:
                thumb_url = f"{base}/ipfs/{anc_version.thumbnail_cid}"
            ancestors.append(
                LineageNode(
                    url=model_uri,
                    name=anc_model.title,
                    author_username=anc_actor.username,
                    author_display_name=anc_actor.display_name,
                    thumbnail_url=thumb_url,
                    depth=depth,
                )
            )
            current_derived_from = anc_version.derived_from_url
        else:
            # Remote ancestor — URL only, name/author null for graceful frontend fallback.
            ancestors.append(LineageNode(url=model_uri, depth=depth))
            current_derived_from = None

        depth += 1

    # ------------------------------------------------------------------
    # Descendants: query model_versions WHERE derived_from_url contains model URI.
    # Depth 1 only for v0.1 (direct children only).
    # ------------------------------------------------------------------
    child_rows = await model_repo.get_lineage_children(model.id)
    descendants: list[LineageNode] = []
    seen_desc_models: set[str] = set()
    for desc_version, desc_model, desc_actor in child_rows:
        if desc_model.id in seen_desc_models:
            continue
        seen_desc_models.add(desc_model.id)
        desc_thumb_url: str | None = None
        if desc_version.thumbnail_cid is not None:
            desc_thumb_url = f"{base}/ipfs/{desc_version.thumbnail_cid}"
        desc_model_url = f"{base}/users/{desc_actor.username}/{desc_model.slug}"
        descendants.append(
            LineageNode(
                url=desc_model_url,
                name=desc_model.title,
                author_username=desc_actor.username,
                author_display_name=desc_actor.display_name,
                thumbnail_url=desc_thumb_url,
                depth=0,
            )
        )

    return LineageResponse(ancestors=ancestors, descendants=descendants)


# ---------------------------------------------------------------------------
# Files list
# ---------------------------------------------------------------------------


@router.get(
    "/{username}/{model_slug}/files",
    response_model=FilesResponse,
    status_code=200,
    summary="List all files for a model (all versions)",
    tags=["models"],
    responses={**_RESPONSES_404, **_RESPONSES_406},
)
async def list_model_files(
    username: str,
    model_slug: str,
    actor_repo: ActorRepoDep,
    model_repo: ModelRepoDep,
    cfg: SettingsDep,
) -> FilesResponse:
    base = cfg.base_url
    actor_id = f"{base}/users/{username}"

    actor = await actor_repo.get_by_id(actor_id)
    if actor is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found")

    model = await model_repo.get_by_author_slug(actor_id, model_slug)
    if model is None:
        raise HTTPException(status_code=404, detail=f"Model '{model_slug}' not found")

    versions = await model_repo.list_versions(model.id)
    files = [
        ModelFileItem(
            name=f"{model_slug}-v{v.version_number}.{model.format.lower()}",
            format=model.format,
            file_url=f"{base}/ipfs/{v.ipfs_cid}",
            file_size=v.file_size,
            content_hash=v.content_hash,
            version_number=v.version_number,
            published_at=v.published_at,
        )
        for v in versions
    ]
    return FilesResponse(files=files)


@router.post(
    "/{username}/{model_slug}/publish",
    response_model=ModelVersionREST,
    status_code=200,
    summary="Publish a draft model",
    tags=["models"],
    responses={
        403: {
            "description": "Cannot publish another actor's model",
            "content": {"application/problem+json": {}},
        },
        409: {
            "description": "Model is already published",
            "content": {"application/problem+json": {}},
        },
        **_RESPONSES_401_406,
        **_RESPONSES_404,
    },
)
async def publish_draft(
    username: str,
    model_slug: str,
    actor_repo: ActorRepoDep,
    model_repo: ModelRepoDep,
    publish_svc: ModelPublishServiceDep,
    federation_send: FederationSendDep,
    db: DatabaseDep,
    current_actor_id: CurrentActorDep,
    cfg: SettingsDep,
) -> ModelVersionREST:
    base = cfg.base_url
    actor_id = f"{base}/users/{username}"

    if current_actor_id != actor_id:
        raise HTTPException(status_code=403, detail="Cannot publish another actor's model")

    actor_orm = await actor_repo.get_by_id(actor_id)
    if actor_orm is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found")

    model = await model_repo.get_by_author_slug(actor_id, model_slug)
    if model is None:
        raise HTTPException(status_code=404, detail=f"Model '{model_slug}' not found")

    if model.status == "published":
        raise HTTPException(status_code=409, detail="Model is already published")

    model = await model_repo.publish(model)

    version = await model_repo.get_latest_version(model.id)
    if version is None:
        raise HTTPException(status_code=404, detail="Model has no versions")

    tags = await model_repo.get_tags(model.id)
    await db.commit()

    # Emit Create activity now that the model is published.
    try:
        version_ap = await publish_svc.build_model_version_ap(model, version, tags)
        version_ap_dict = version_ap.model_dump(by_alias=True, mode="json")
        activity_id = f"{version.id}#create"
        activity_json = build_create_activity(
            actor_id=actor_orm.id,
            actor_followers_url=actor_orm.followers_url,
            model_version_ap=version_ap_dict,
            instance_domain=settings.instance_domain,
            activity_id=activity_id,
        )
        await federation_send.deliver_to_followers(db, activity_json, actor_orm)
        await db.commit()
    except Exception:
        logger.exception(
            "Failed to deliver Create activity after draft publish — model was published",
            model_id=model.id,
        )

    return await publish_svc.build_model_version_rest(model, version, 0, 0, tags)



# ---------------------------------------------------------------------------
# Like / Unlike
# ---------------------------------------------------------------------------


from pydantic import BaseModel as _BaseModel
from sqlalchemy import select as _select, delete as _delete


class LikeResponse(_BaseModel):
    liked: bool
    like_count: int


@router.post(
    "/{username}/{model_slug}/like",
    response_model=LikeResponse,
    status_code=200,
    summary="Like a model",
    tags=["models"],
    responses={**_RESPONSES_401_406, **_RESPONSES_404},
)
async def like_model(
    username: str,
    model_slug: str,
    actor_repo: ActorRepoDep,
    model_repo: ModelRepoDep,
    federation_send: FederationSendDep,
    db: DatabaseDep,
    current_actor_id: CurrentActorDep,
) -> LikeResponse:
    from sqlalchemy import func as _func
    base = _base_url()
    # {username}/{model_slug} identifies the model to like — not the liker.
    # Resolves both local-authored and remote-authored (shadow) models so a
    # cross-instance Like (e.g. Bob@B liking Alice@A's model) works.
    model, _author = await _resolve_model_or_404(model_repo, username, model_slug)

    # The liker is current_actor_id — fetch their actor for federation
    liker_orm = await actor_repo.get_by_id(current_actor_id)
    if liker_orm is None:
        raise HTTPException(status_code=404, detail="Authenticated actor not found")

    existing = await db.execute(
        _select(LikeORM).where(LikeORM.actor_id == current_actor_id, LikeORM.object_uri == model.id)
    )
    if existing.scalar_one_or_none() is None:
        activity_id = f"{base}/objects/{uuid.uuid4()}#like"
        db.add(LikeORM(actor_id=current_actor_id, object_uri=model.id, activity_id=activity_id))
        await db.commit()
        # Federate Like activity from the liker to their followers
        actor_orm = liker_orm
        if actor_orm.private_key_pem is not None:
            try:
                import json as _json
                like_activity = {
                    "@context": "https://www.w3.org/ns/activitystreams",
                    "type": "Like",
                    "id": activity_id,
                    "actor": current_actor_id,
                    "object": model.id,
                    "published": datetime.now(UTC).isoformat(),
                }
                await federation_send.deliver_to_followers(db, _json.dumps(like_activity), actor_orm)
                await db.commit()
            except Exception:
                pass

    count_result = await db.execute(
        _select(_func.count()).select_from(LikeORM).where(LikeORM.object_uri == model.id)
    )
    return LikeResponse(liked=True, like_count=int(count_result.scalar_one()))


@router.delete(
    "/{username}/{model_slug}/like",
    response_model=LikeResponse,
    status_code=200,
    summary="Unlike a model",
    tags=["models"],
    responses={**_RESPONSES_401_406, **_RESPONSES_404},
)
async def unlike_model(
    username: str,
    model_slug: str,
    actor_repo: ActorRepoDep,
    model_repo: ModelRepoDep,
    db: DatabaseDep,
    current_actor_id: CurrentActorDep,
) -> LikeResponse:
    from sqlalchemy import func as _func
    model, _author = await _resolve_model_or_404(model_repo, username, model_slug)

    await db.execute(
        _delete(LikeORM).where(LikeORM.actor_id == current_actor_id, LikeORM.object_uri == model.id)
    )
    await db.commit()
    count_result = await db.execute(
        _select(_func.count()).select_from(LikeORM).where(LikeORM.object_uri == model.id)
    )
    return LikeResponse(liked=False, like_count=int(count_result.scalar_one()))


# ---------------------------------------------------------------------------
# Bookmark (private, local-only)
# ---------------------------------------------------------------------------


class BookmarkResponse(_BaseModel):
    bookmarked: bool


@router.post(
    "/{username}/{model_slug}/bookmark",
    response_model=BookmarkResponse,
    status_code=200,
    summary="Bookmark a model (private, local-only — never federated)",
    tags=["models"],
    responses={**_RESPONSES_401_406, **_RESPONSES_404},
)
async def bookmark_model(
    username: str,
    model_slug: str,
    actor_repo: ActorRepoDep,
    model_repo: ModelRepoDep,
    db: DatabaseDep,
    current_actor_id: CurrentActorDep,
) -> BookmarkResponse:
    model, _author = await _resolve_model_or_404(model_repo, username, model_slug)

    existing = await db.execute(
        _select(BookmarkORM).where(
            BookmarkORM.actor_id == current_actor_id, BookmarkORM.object_uri == model.id
        )
    )
    if existing.scalar_one_or_none() is None:
        db.add(BookmarkORM(actor_id=current_actor_id, object_uri=model.id))
        await db.commit()

    return BookmarkResponse(bookmarked=True)


@router.delete(
    "/{username}/{model_slug}/bookmark",
    response_model=BookmarkResponse,
    status_code=200,
    summary="Remove a bookmark",
    tags=["models"],
    responses={**_RESPONSES_401_406, **_RESPONSES_404},
)
async def unbookmark_model(
    username: str,
    model_slug: str,
    actor_repo: ActorRepoDep,
    model_repo: ModelRepoDep,
    db: DatabaseDep,
    current_actor_id: CurrentActorDep,
) -> BookmarkResponse:
    model, _author = await _resolve_model_or_404(model_repo, username, model_slug)

    await db.execute(
        _delete(BookmarkORM).where(
            BookmarkORM.actor_id == current_actor_id, BookmarkORM.object_uri == model.id
        )
    )
    await db.commit()
    return BookmarkResponse(bookmarked=False)


# ---------------------------------------------------------------------------
# Boost (Announce activity)
# ---------------------------------------------------------------------------


class BoostResponse(_BaseModel):
    boosted: bool


@router.post(
    "/{username}/{model_slug}/boost",
    response_model=BoostResponse,
    status_code=200,
    summary="Boost a model (Announce activity to followers)",
    tags=["models"],
    responses={**_RESPONSES_401_406, **_RESPONSES_404},
)
async def boost_model(
    username: str,
    model_slug: str,
    actor_repo: ActorRepoDep,
    model_repo: ModelRepoDep,
    federation_send: FederationSendDep,
    db: DatabaseDep,
    current_actor_id: CurrentActorDep,
) -> BoostResponse:
    """Announce (boost) a model to the current actor's followers.

    Emits an AP Announce activity. Mastodon renders this as a boost.
    The target {username}/{model_slug} is the model being boosted;
    the booster is current_actor_id.
    """
    import json as _json  # noqa: PLC0415

    base = _base_url()
    model, author_orm = await _resolve_model_or_404(model_repo, username, model_slug, actor_repo)
    author_id = author_orm.id if author_orm is not None else model.author_id

    booster_orm = await actor_repo.get_by_id(current_actor_id)
    if booster_orm is None:
        raise HTTPException(status_code=404, detail="Authenticated actor not found")

    announce_id = f"{base}/objects/{uuid.uuid4()}#announce"
    published_at = datetime.now(UTC)

    # Persist announce locally so it appears in the booster's timeline immediately
    from built.infrastructure.db.models import AnnounceORM  # noqa: PLC0415
    existing_announce = await db.execute(
        _select(AnnounceORM).where(
            AnnounceORM.actor_id == current_actor_id,
            AnnounceORM.object_uri == model.id,
        )
    )
    if existing_announce.scalar_one_or_none() is None:
        db.add(AnnounceORM(
            id=announce_id,
            actor_id=current_actor_id,
            object_uri=model.id,
            published_at=published_at,
        ))
        await db.commit()

    announce_activity = {
        "@context": "https://www.w3.org/ns/activitystreams",
        "type": "Announce",
        "id": announce_id,
        "actor": current_actor_id,
        "object": model.id,
        "published": published_at.isoformat(),
        "to": ["https://www.w3.org/ns/activitystreams#Public"],
        "cc": [booster_orm.followers_url, author_id],
    }

    if booster_orm.private_key_pem is not None:
        try:
            await federation_send.deliver_to_followers(db, _json.dumps(announce_activity), booster_orm)
            if author_orm is not None and not author_orm.is_local:
                await federation_send.deliver_to_inbox(
                    db, _json.dumps(announce_activity), author_orm.inbox_url, booster_orm
                )
            await db.commit()
        except Exception:
            logger.exception("Failed to federate boost — returning success", announce_id=announce_id)

    return BoostResponse(boosted=True)
