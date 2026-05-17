from datetime import UTC, datetime
from typing import Annotated, Any

from fastapi import APIRouter, File, HTTPException, Request, UploadFile
from fastapi.responses import JSONResponse
from loguru import logger

from built.infrastructure.federation.activities import build_create_activity
from built.interface.dependencies.config import settings
from built.interface.dependencies.db import ActorRepoDep, DatabaseDep, ModelRepoDep
from built.interface.dependencies.federation import FederationSendDep
from built.interface.dependencies.models import ModelPublishServiceDep, RemixServiceDep
from built.interface.schemas.activities import BuiltActivity
from built.interface.schemas.base import AP_CONTEXT, OrderedCollection
from built.interface.schemas.models import (
    MainFile,
    ModelCreateRequest,
    ModelVersionAP,
    ModelVersionCreateRequest,
    ModelVersionREST,
)

router = APIRouter(prefix="/users", tags=["models"])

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


def _base_url() -> str:
    return settings.base_url


def _mock_model_ap(username: str, model_slug: str, version: int = 1) -> dict:  # type: ignore[type-arg]
    base = _base_url()
    model_url = f"{base}/users/{username}/{model_slug}"
    actor_url = f"{base}/users/{username}"
    return ModelVersionAP(
        **{
            "@context": AP_CONTEXT,
            "id": f"{model_url}/v/{version}",
            "url": model_url,
            "name": "Parametric Bracket",
            "attributedTo": actor_url,
            "published": datetime(2026, 3, 1, 12, 0, 0, tzinfo=UTC),
            "to": ["https://www.w3.org/ns/activitystreams#Public"],
            "cc": [f"{actor_url}/followers"],
            "content": (
                "<p><strong>Parametric Bracket</strong> · FCStd · CC-BY-4.0</p>"
                "<p>Fully parametric shelf bracket. Adjust width, depth, and wall "
                "thickness in the FreeCAD spreadsheet.</p>"
            ),
            "summary": "Fully parametric shelf bracket for FreeCAD.",
            "license": "CC-BY-4.0",
            "format": "FCStd",
            "version": version,
            "mainFile": MainFile(
                href="ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi",
                mediaType="application/octet-stream",
                fileSize=204800,
                contentHash="sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
            ).model_dump(by_alias=True),
            "thumbnail": None,
            "mirrors": [],
            "parameters": None,
            "tag": [
                {
                    "type": "Hashtag",
                    "name": "#FreeCAD",
                    "href": f"{base}/tags/freecad",
                },
                {
                    "type": "Hashtag",
                    "name": "#OpenHardware",
                    "href": f"{base}/tags/openhardware",
                },
            ],
            "attachment": [
                {
                    "type": "Image",
                    "href": (
                        f"{base}/ipfs/bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi"
                    ),
                    "mediaType": "image/png",
                    "width": 800,
                    "height": 600,
                }
            ],
            "derivedFrom": None,
        }
    ).model_dump(by_alias=True, mode="json")


def _mock_model_rest(username: str, model_slug: str, version: int = 1) -> dict:  # type: ignore[type-arg]
    base = _base_url()
    model_url = f"{base}/users/{username}/{model_slug}"
    return ModelVersionREST(
        id=f"{model_url}/v/{version}",
        url=model_url,
        name="Parametric Bracket",
        author=username,
        version=version,
        format="FCStd",
        license="CC-BY-4.0",
        file_url=f"{base}/ipfs/bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi",
        file_size=204800,
        content_hash="sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
        thumbnail_url=None,
        build_count=0,
        pin_count=0,
        remix_count=0,
        published_at=datetime(2026, 3, 1, 12, 0, 0, tzinfo=UTC),
        derived_from=None,
    ).model_dump(by_alias=True, mode="json")


def _select_media_type(accept_mode: str) -> str:
    return "application/activity+json" if accept_mode == "ap" else "application/json"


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
async def get_model(username: str, model_slug: str, request: Request) -> JSONResponse:
    accept_mode: str = request.state.accept_mode
    if accept_mode == "ap":
        content = _mock_model_ap(username, model_slug)
    else:
        content = _mock_model_rest(username, model_slug)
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
    username: str, model_slug: str, version: int, request: Request
) -> JSONResponse:
    accept_mode: str = request.state.accept_mode
    if accept_mode == "ap":
        content = _mock_model_ap(username, model_slug, version=version)
    else:
        content = _mock_model_rest(username, model_slug, version=version)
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
async def get_model_versions(username: str, model_slug: str, request: Request) -> JSONResponse:
    base = _base_url()
    url = f"{base}/users/{username}/{model_slug}/versions"
    # Stub returns 1 item to exercise the non-empty path in contract tests.
    content = OrderedCollection(
        **{"@context": AP_CONTEXT, "id": url, "totalItems": 1, "first": f"{url}?cursor=stub"}
    ).model_dump(by_alias=True)
    accept_mode: str = request.state.accept_mode
    return JSONResponse(content=content, media_type=_select_media_type(accept_mode))


@router.post(
    "/{username}/models",
    response_model=ModelVersionREST,
    status_code=201,
    summary="Create a new model",
    description=(
        "Create a new model under the authenticated actor's namespace. "
        "Reserves the slug, stores metadata, and returns the draft model object. "
        "Session authentication required (Bearer token). "
        "No AP activity is emitted until the first file is published."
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
async def create_model(
    username: str, body: ModelCreateRequest, request: Request
) -> ModelVersionREST:
    import re

    base = _base_url()
    slug = re.sub(r"[^a-z0-9]+", "-", body.name.lower()).strip("-") or "new-model"
    model_url = f"{base}/users/{username}/{slug}"
    return ModelVersionREST(
        id=f"{model_url}/v/1",
        url=model_url,
        name=body.name,
        author=username,
        version=1,
        format=body.format,
        license=body.license,
        file_url="",
        file_size=0,
        content_hash="sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
        thumbnail_url=None,
        build_count=0,
        pin_count=0,
        remix_count=0,
        published_at=datetime(2026, 5, 17, 0, 0, 0, tzinfo=UTC),
        derived_from=None,
    )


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
    body: ModelVersionCreateRequest,
    request: Request,
    file: Annotated[UploadFile | None, File(description="Model file to upload")] = None,
) -> ModelVersionREST:
    base = _base_url()
    model_url = f"{base}/users/{username}/{model_slug}"
    # Stub: always returns version 2 as the new version.
    return ModelVersionREST(
        id=f"{model_url}/v/2",
        url=model_url,
        name="Parametric Bracket",
        author=username,
        version=2,
        format="FCStd",
        license="CC-BY-4.0",
        file_url=f"{base}/ipfs/bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi",
        file_size=204800,
        content_hash="sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
        thumbnail_url=None,
        build_count=0,
        pin_count=0,
        remix_count=0,
        published_at=datetime(2026, 5, 17, 0, 0, 0, tzinfo=UTC),
        derived_from=None,
    )


@router.post(
    "/{username}/{model_slug}/built",
    response_model=None,
    status_code=202,
    summary="Submit a Built activity",
    description=(
        "Submit a Built activity recording a physical realisation of a model. "
        "Body may include a photo, material, machine, and notes. "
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
    username: str, model_slug: str, body: BuiltActivity, request: Request
) -> JSONResponse:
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
async def post_pin(username: str, model_slug: str, request: Request) -> JSONResponse:
    return JSONResponse(
        content={"status": "accepted"},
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
    body: ModelCreateRequest,
    request: Request,
    remix_svc: RemixServiceDep,
    publish_svc: ModelPublishServiceDep,
    actor_repo: ActorRepoDep,
    model_repo: ModelRepoDep,
    federation_send: FederationSendDep,
    db: DatabaseDep,
    file: Annotated[UploadFile | None, File(description="Remix model file")] = None,
) -> ModelVersionREST:
    base = _base_url()
    parent_model_url = f"{base}/users/{username}/{model_slug}"

    # Resolve the author from the path username — the actor must exist locally.
    actor_id = f"{base}/users/{username}"
    actor_orm = await actor_repo.get_by_id(actor_id)
    if actor_orm is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found")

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
        tags = await model_repo.get_tags(model.id)
        version_ap = await publish_svc.build_model_version_ap(model, version, tags)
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
