from typing import Annotated, Any

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse
from loguru import logger

from built.infrastructure.federation.activities import build_create_activity
from built.interface.dependencies.actors import SettingsDep
from built.interface.dependencies.auth import CurrentActorDep
from built.interface.dependencies.config import settings
from built.interface.dependencies.db import ActorRepoDep, DatabaseDep, ModelRepoDep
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
    ModelCreateRequest,
    ModelVersionREST,
)

router = APIRouter(prefix="/users", tags=["models"])


def _base_url() -> str:
    return settings.base_url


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
) -> JSONResponse:
    base = _base_url()
    actor_id = f"{base}/users/{username}"
    actor = await actor_repo.get_by_id(actor_id)
    if actor is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found")

    model = await model_repo.get_by_author_slug(actor_id, model_slug)
    if model is None:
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
        result_rest = await publish_svc.build_model_version_rest(
            model, version, build_count, pin_count
        )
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
            model, version_orm, build_count, pin_count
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
    file: Annotated[UploadFile | None, File(description="Model file")] = None,
    thumbnail: Annotated[UploadFile | None, File(description="Optional thumbnail PNG")] = None,
) -> ModelVersionREST:
    base = _base_url()
    actor_id = f"{base}/users/{username}"

    if current_actor_id != actor_id:
        raise HTTPException(status_code=403, detail="Cannot publish to another actor's namespace")

    actor_orm = await actor_repo.get_by_id(actor_id)
    if actor_orm is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found")

    tag_list = [t.strip() for t in tags.split(",") if t.strip()] if tags else []
    body = ModelCreateRequest(
        name=name, description=description, license=license, format=format, tags=tag_list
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

    try:
        model, version = await publish_svc.create_model(
            author_id=actor_id,
            request=body,
            file_content=file_content,
            media_type=media_type,
            filename=filename,
            thumbnail_cid=thumbnail_cid,
        )
    except ValueError as exc:
        msg = str(exc)
        if "already taken" in msg:
            raise HTTPException(status_code=409, detail=msg) from exc
        raise HTTPException(status_code=422, detail=msg) from exc

    await db.commit()

    # Emit Create activity to followers after commit.
    try:
        tag_list_saved = await model_repo.get_tags(model.id)
        version_ap = await publish_svc.build_model_version_ap(model, version, tag_list_saved)
        version_ap_dict = version_ap.model_dump(by_alias=True, mode="json")
        activity_id = f"{version.id}#create"
        activity_json = build_create_activity(
            actor_orm=actor_orm,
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

    return await publish_svc.build_model_version_rest(model, version, 0, 0)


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

    return await publish_svc.build_model_version_rest(model, version, 0, 0)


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
) -> JSONResponse:
    base = _base_url()
    actor_id = f"{base}/users/{username}"

    actor = await actor_repo.get_by_id(actor_id)
    if actor is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found")

    model = await model_repo.get_by_author_slug(actor_id, model_slug)
    if model is None:
        raise HTTPException(status_code=404, detail=f"Model '{model_slug}' not found")

    version = await model_repo.get_latest_version(model.id)
    if version is None:
        raise HTTPException(status_code=404, detail="Model has no published versions")

    # Normalise fields across both request shapes.
    photo_cid: str | None = None
    if isinstance(body, BuiltActivity):
        if body.photo is not None:
            # Store the IPFS CID extracted from the photo href if it's an ipfs:// URI.
            href = body.photo.href
            if href.startswith("ipfs://"):
                photo_cid = href.removeprefix("ipfs://")
        material = body.material
        machine = body.machine
        notes = body.notes
    else:
        photo_cid = body.photo_cid
        material = body.material
        machine = body.machine
        notes = body.notes

    try:
        await interaction_svc.record_build(
            builder_id=current_actor_id,
            model_version_id=version.id,
            photo_cid=photo_cid,
            material=material,
            machine=machine,
            notes=notes,
        )
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc

    await db.commit()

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
) -> JSONResponse:
    base = _base_url()
    actor_id = f"{base}/users/{username}"

    actor = await actor_repo.get_by_id(actor_id)
    if actor is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found")

    model = await model_repo.get_by_author_slug(actor_id, model_slug)
    if model is None:
        raise HTTPException(status_code=404, detail=f"Model '{model_slug}' not found")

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

    await db.commit()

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
            author_inbox = actor.inbox_url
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
    file: Annotated[UploadFile | None, File(description="Remix model file")] = None,
) -> ModelVersionREST:
    base = _base_url()
    parent_model_url = f"{base}/users/{username}/{model_slug}"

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
            actor_orm=actor_orm,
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

    return await publish_svc.build_model_version_rest(model, version, 0, 0)
