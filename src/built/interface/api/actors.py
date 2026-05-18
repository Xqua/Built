from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import JSONResponse
from loguru import logger
from pydantic import BaseModel

from built.infrastructure.federation.activities import build_follow_activity
from built.interface.dependencies.actors import SettingsDep
from built.interface.dependencies.auth import CurrentActorDep
from built.interface.dependencies.db import ActorRepoDep, DatabaseDep, ModelRepoDep
from built.interface.dependencies.federation import FederationSendDep, InboxHandlerServiceDep
from built.interface.schemas.activities import BuiltActivity, CreateActivity
from built.interface.schemas.actors import PersonAP, PersonREST
from built.interface.schemas.base import AP_CONTEXT, OrderedCollection, OrderedCollectionPage
from built.interface.schemas.models import MainFile, ModelVersionAP

router = APIRouter(prefix="/users", tags=["actors"])

# Common RFC 7807 response documentation shared across actor endpoints.
_RESPONSES_406: dict[int | str, dict[str, Any]] = {
    406: {
        "description": "Accept header cannot be satisfied",
        "content": {"application/problem+json": {}},
    },
}

_RESPONSES_401_406: dict[int | str, dict[str, Any]] = {
    401: {
        "description": "HTTP Signature absent, expired, or invalid",
        "content": {"application/problem+json": {}},
    },
    406: {
        "description": "Accept header cannot be satisfied",
        "content": {"application/problem+json": {}},
    },
    422: {
        "description": "Malformed activity body or missing required fields",
        "content": {"application/problem+json": {}},
    },
}


def _mock_person_ap(username: str, base: str) -> dict:  # type: ignore[type-arg]
    actor_url = f"{base}/users/{username}"
    return PersonAP(
        **{
            "@context": AP_CONTEXT,
            "id": actor_url,
            "url": actor_url,
            "name": f"{username.capitalize()} Builder",
            "preferredUsername": username,
            "summary": (
                "<p>Parametric model maker. Building open hardware one commit at a time.</p>"
            ),
            "icon": None,
            "inbox": f"{actor_url}/inbox",
            "outbox": f"{actor_url}/outbox",
            "followers": f"{actor_url}/followers",
            "following": f"{actor_url}/following",
            "publicKey": {
                "id": f"{actor_url}#main-key",
                "owner": actor_url,
                "publicKeyPem": (
                    "-----BEGIN PUBLIC KEY-----\n"
                    "MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA2a2rwplBQLF29amygykE\n"
                    "MmYz0+Kcj3bKBp29WNiidNUFTMaIV/TRFoCBMBn3frBMeEG3uyMSW5NBo1BN7MKe\n"
                    "-----END PUBLIC KEY-----\n"
                ),
            },
            "published": datetime(2026, 1, 15, 10, 0, 0, tzinfo=UTC),
        }
    ).model_dump(by_alias=True, mode="json")


def _mock_person_rest(username: str, base: str) -> dict:  # type: ignore[type-arg]
    return PersonREST(
        id=f"{base}/users/{username}",
        username=username,
        display_name=f"{username.capitalize()} Builder",
        bio="Parametric model maker. Building open hardware one commit at a time.",
        avatar_url=None,
        model_count=3,
        follower_count=12,
        following_count=5,
        joined_at=datetime(2026, 1, 15, 10, 0, 0, tzinfo=UTC),
    ).model_dump(by_alias=True, mode="json")


def _empty_collection(url: str) -> dict:  # type: ignore[type-arg]
    return OrderedCollection(
        **{"@context": AP_CONTEXT, "id": url, "totalItems": 0, "first": None}
    ).model_dump(by_alias=True)


@router.get(
    "/{username}",
    response_model=None,
    status_code=200,
    summary="Get actor profile",
    description=(
        "Returns the ActivityPub Person object for the given username. "
        "Responds with full JSON-LD when Accept is application/activity+json "
        "or application/ld+json with the ActivityStreams profile. "
        "Responds with the simplified REST shape when Accept is application/json. "
        "Includes the actor's publicKey object required for HTTP Signature verification."
    ),
    tags=["actors"],
    responses={
        200: {
            "description": "Person document (AP or REST based on Accept header)",
            "content": {
                "application/activity+json": {},
                "application/json": {},
            },
        },
        404: {
            "description": "Actor not found",
            "content": {"application/problem+json": {}},
        },
        **_RESPONSES_406,
    },
)
async def get_actor(
    username: str,
    request: Request,
    cfg: SettingsDep,
    actor_repo: ActorRepoDep,
) -> JSONResponse:
    base = cfg.base_url
    accept_mode: str = request.state.accept_mode

    # Try to look up the actor from the database first; fall back to mock if not found.
    actor_orm = await actor_repo.get_local_by_username(username)

    if actor_orm is not None:
        actor_url = actor_orm.id
        if accept_mode == "ap":
            content = PersonAP(
                **{
                    "@context": AP_CONTEXT,
                    "id": actor_url,
                    "url": actor_url,
                    "name": actor_orm.display_name or username.capitalize(),
                    "preferredUsername": username,
                    "summary": actor_orm.bio or "",
                    "icon": None,
                    "inbox": actor_orm.inbox_url,
                    "outbox": actor_orm.outbox_url,
                    "followers": actor_orm.followers_url,
                    "following": actor_orm.following_url,
                    "publicKey": {
                        "id": f"{actor_url}#main-key",
                        "owner": actor_url,
                        "publicKeyPem": actor_orm.public_key_pem,
                    },
                    "published": actor_orm.created_at,
                }
            ).model_dump(by_alias=True, mode="json")
            media_type = "application/activity+json"
        else:
            content = PersonREST(
                id=actor_url,
                username=username,
                display_name=actor_orm.display_name or username.capitalize(),
                bio=actor_orm.bio,
                avatar_url=actor_orm.avatar_url,
                model_count=0,
                follower_count=0,
                following_count=0,
                joined_at=actor_orm.created_at,
            ).model_dump(by_alias=True, mode="json")
            media_type = "application/json"
    else:
        # Fall back to mock data when actor is not in the database.
        if accept_mode == "ap":
            content = _mock_person_ap(username, base)
            media_type = "application/activity+json"
        else:
            content = _mock_person_rest(username, base)
            media_type = "application/json"

    return JSONResponse(content=content, media_type=media_type)


@router.post(
    "/{username}/inbox",
    response_model=None,
    status_code=202,
    summary="Receive federated activity",
    description=(
        "ActivityPub inbox endpoint. Accepts signed federated activities from "
        "remote actors. "
        "HTTP Signature (Cavage draft-12, RSA-SHA256) MUST be present on every "
        "inbound request. Required signed headers: (request-target), host, date, digest. "
        "Returns 202 on first receipt (activity accepted for async processing). "
        "Returns 200 if the same Activity.id was already received (idempotent). "
        "Returns 401 if the HTTP Signature is absent, expired, or fails verification. "
        "Returns 422 if the activity body is malformed or missing required fields."
    ),
    tags=["actors"],
    responses={**_RESPONSES_401_406},
)
async def post_inbox(
    username: str,
    request: Request,
    db: DatabaseDep,
    inbox_handler: InboxHandlerServiceDep,
) -> JSONResponse:
    body = await request.body()
    headers = dict(request.headers)
    method = request.method
    path = request.url.path

    status_code, message = await inbox_handler.handle_inbox_post(
        session=db,
        method=method,
        path=path,
        headers=headers,
        body=body,
    )

    # Commit the session so writes from the inbox processor are persisted.
    if status_code in (200, 202):
        await db.commit()

    return JSONResponse(
        content={"status": message},
        status_code=status_code,
        media_type="application/json",
    )


@router.get(
    "/{username}/outbox",
    response_model=None,
    status_code=200,
    summary="Get actor outbox",
    description=(
        "Returns a paginated OrderedCollection of activities published by this actor. "
        "Without a cursor, returns the collection envelope with totalItems and first page link. "
        "Pass ?cursor=<opaque> to fetch a specific page (OrderedCollectionPage). "
        "See pagination spec in api-design §3."
    ),
    tags=["actors"],
    responses={
        200: {
            "description": "OrderedCollection envelope",
            "content": {
                "application/activity+json": {},
                "application/json": {},
            },
        },
        **_RESPONSES_406,
    },
)
async def get_outbox(
    username: str,
    request: Request,
    model_repo: ModelRepoDep,
    cfg: SettingsDep,
) -> JSONResponse:
    base = cfg.base_url
    actor_id = f"{base}/users/{username}"
    outbox_url = f"{actor_id}/outbox"
    accept_mode: str = request.state.accept_mode
    media_type = "application/activity+json" if accept_mode == "ap" else "application/json"

    pairs = await model_repo.list_latest_versions_by_author(actor_id, limit=20)

    items: list[dict[str, Any]] = []
    for model, version in pairs:
        main_file = MainFile(
            href=f"ipfs://{version.ipfs_cid}",
            mediaType=version.media_type,
            fileSize=version.file_size,
            contentHash=version.content_hash,
        )
        model_ap = ModelVersionAP(
            **{
                "@context": AP_CONTEXT,
                "id": version.id,
                "url": model.id,
                "name": model.title,
                "attributedTo": actor_id,
                "published": version.published_at,
                "to": ["https://www.w3.org/ns/activitystreams#Public"],
                "cc": [f"{actor_id}/followers"],
                "content": model.description,
                "summary": model.title,
                "license": model.license,
                "format": model.format,
                "version": version.version_number,
                "mainFile": main_file,
            }
        )
        activity_id = f"{base}/activities/create/{version.id.rsplit('/', 1)[-1]}"
        create = CreateActivity(
            **{
                "@context": AP_CONTEXT,
                "id": activity_id,
                "actor": actor_id,
                "to": ["https://www.w3.org/ns/activitystreams#Public"],
                "cc": [f"{actor_id}/followers"],
                "published": version.published_at,
                "object": model_ap,
            }
        )
        items.append(create.model_dump(by_alias=True, mode="json"))

    page_url = f"{outbox_url}?page=1"
    if accept_mode == "ap":
        if not items:
            content = _empty_collection(outbox_url)
        else:
            content = OrderedCollectionPage(
                **{
                    "@context": AP_CONTEXT,
                    "id": page_url,
                    "partOf": outbox_url,
                    "totalItems": len(items),
                    "first": None,
                    "orderedItems": items,
                    "next": None,
                }
            ).model_dump(by_alias=True)
    else:
        content = OrderedCollectionPage(
            **{
                "@context": AP_CONTEXT,
                "id": page_url,
                "partOf": outbox_url,
                "totalItems": len(items),
                "first": None,
                "orderedItems": items,
                "next": None,
            }
        ).model_dump(by_alias=True)

    return JSONResponse(content=content, media_type=media_type)


@router.get(
    "/{username}/followers",
    response_model=None,
    status_code=200,
    summary="Get actor followers",
    description=(
        "Returns a paginated OrderedCollection of actor URIs that follow this actor. "
        "Collection items are actor URIs (strings), not full Person objects."
    ),
    tags=["actors"],
    responses={
        200: {
            "description": "OrderedCollection of follower URIs",
            "content": {
                "application/activity+json": {},
                "application/json": {},
            },
        },
        **_RESPONSES_406,
    },
)
async def get_followers(
    username: str,
    request: Request,
    cfg: SettingsDep,
    actor_repo: ActorRepoDep,
) -> JSONResponse:
    base = cfg.base_url
    actor_id = f"{base}/users/{username}"
    url = f"{actor_id}/followers"
    accept_mode: str = request.state.accept_mode
    media_type = "application/activity+json" if accept_mode == "ap" else "application/json"

    followers = await actor_repo.get_followers(actor_id=actor_id, limit=1000, cursor=None)
    items = [f.id for f in followers]
    content = OrderedCollection(
        **{
            "@context": AP_CONTEXT,
            "id": url,
            "totalItems": len(items),
            "orderedItems": items,
        }
    ).model_dump(by_alias=True)
    return JSONResponse(content=content, media_type=media_type)


@router.get(
    "/{username}/following",
    response_model=None,
    status_code=200,
    summary="Get actor following",
    description=("Returns a paginated OrderedCollection of actor URIs that this actor follows."),
    tags=["actors"],
    responses={
        200: {
            "description": "OrderedCollection of following URIs",
            "content": {
                "application/activity+json": {},
                "application/json": {},
            },
        },
        **_RESPONSES_406,
    },
)
async def get_following(
    username: str,
    request: Request,
    cfg: SettingsDep,
    actor_repo: ActorRepoDep,
) -> JSONResponse:
    base = cfg.base_url
    actor_id = f"{base}/users/{username}"
    url = f"{actor_id}/following"
    accept_mode: str = request.state.accept_mode
    media_type = "application/activity+json" if accept_mode == "ap" else "application/json"

    following = await actor_repo.get_following(actor_id=actor_id, limit=1000, cursor=None)
    items = [f.id for f in following]
    content = OrderedCollection(
        **{
            "@context": AP_CONTEXT,
            "id": url,
            "totalItems": len(items),
            "orderedItems": items,
        }
    ).model_dump(by_alias=True)
    return JSONResponse(content=content, media_type=media_type)


class FollowRequest(BaseModel):
    """Request body for the follow endpoint."""

    target_actor_url: str
    """The AP actor URL of the actor to follow (must be https://)."""
    target_inbox_url: str | None = None
    """Optional: override the inbox URL. Defaults to <target_actor_url>/inbox."""


@router.post(
    "/{username}/follow",
    response_model=None,
    status_code=202,
    summary="Follow a remote actor",
    description=(
        "Build and enqueue a Follow activity targeting the given remote actor. "
        "The Follow is signed with the local actor's private key and delivered "
        "via the federation delivery queue. Session authentication required."
    ),
    tags=["actors"],
    responses={
        202: {"description": "Follow activity enqueued"},
        **_RESPONSES_401_406,
    },
)
async def follow_actor(
    username: str,
    body: FollowRequest,
    actor_repo: ActorRepoDep,
    db: DatabaseDep,
    cfg: SettingsDep,
    current_actor_id: CurrentActorDep,
    federation_send: FederationSendDep,
) -> JSONResponse:
    base = cfg.base_url
    actor_id = f"{base}/users/{username}"

    if current_actor_id != actor_id:
        raise HTTPException(status_code=403, detail="Cannot follow on behalf of another actor")

    actor_orm = await actor_repo.get_by_id(actor_id)
    if actor_orm is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found")

    target_url = body.target_actor_url
    target_inbox = body.target_inbox_url or f"{target_url.rstrip('/')}/inbox"

    # Build a unique activity_id for this Follow.
    import time  # noqa: PLC0415

    ts = int(time.time())
    activity_id = f"{actor_id}/activities/follow-{ts}"

    activity_json = build_follow_activity(
        follower_orm=actor_orm,
        following_url=target_url,
        activity_id=activity_id,
    )

    try:
        await federation_send.deliver_to_inbox(
            session=db,
            activity_json=activity_json,
            target_inbox=target_inbox,
            actor_orm=actor_orm,
        )
        await db.commit()
    except Exception as exc:
        logger.exception("Failed to enqueue Follow delivery", target=target_url, error=str(exc))
        raise HTTPException(status_code=500, detail="Failed to enqueue Follow activity") from exc

    return JSONResponse(
        content={"status": "accepted", "activity_id": activity_id},
        status_code=202,
    )


@router.get(
    "/{username}/pinned",
    response_model=None,
    status_code=200,
    summary="Get actor pinned models",
    description=(
        "Returns a paginated OrderedCollection of Model URIs pinned by this actor. "
        "Pinned models are replicated to the instance's IPFS node."
    ),
    tags=["actors"],
    responses={
        200: {
            "description": "OrderedCollection of pinned Model URIs",
            "content": {
                "application/activity+json": {},
                "application/json": {},
            },
        },
        **_RESPONSES_406,
    },
)
async def get_pinned(
    username: str,
    request: Request,
    cfg: SettingsDep,
    model_repo: ModelRepoDep,
) -> JSONResponse:
    base = cfg.base_url
    actor_id = f"{base}/users/{username}"
    url = f"{actor_id}/pinned"
    accept_mode: str = request.state.accept_mode
    media_type = "application/activity+json" if accept_mode == "ap" else "application/json"

    pins = await model_repo.list_pins_by_actor(actor_id=actor_id)
    items = [pin.model_version_id for pin in pins]
    content = OrderedCollection(
        **{
            "@context": AP_CONTEXT,
            "id": url,
            "totalItems": len(items),
            "orderedItems": items,
        }
    ).model_dump(by_alias=True)
    return JSONResponse(content=content, media_type=media_type)


@router.get(
    "/{username}/built",
    response_model=None,
    status_code=200,
    summary="Get actor built activities",
    description=(
        "Returns a paginated OrderedCollection of Built activities submitted by this actor. "
        "Each item is a Built activity recording a physical realisation of a model."
    ),
    tags=["actors"],
    responses={
        200: {
            "description": "OrderedCollection of Built activity objects",
            "content": {
                "application/activity+json": {},
                "application/json": {},
            },
        },
        **_RESPONSES_406,
    },
)
async def get_built(
    username: str,
    request: Request,
    model_repo: ModelRepoDep,
    cfg: SettingsDep,
) -> JSONResponse:
    base = cfg.base_url
    actor_id = f"{base}/users/{username}"
    built_url = f"{actor_id}/built"
    accept_mode: str = request.state.accept_mode
    media_type = "application/activity+json" if accept_mode == "ap" else "application/json"

    builds = await model_repo.list_builds_by_actor(actor_id, limit=20)

    items: list[dict[str, Any]] = []
    for build in builds:
        built_act = BuiltActivity(
            **{
                "@context": AP_CONTEXT,
                "id": build.id,
                "actor": actor_id,
                "to": ["https://www.w3.org/ns/activitystreams#Public"],
                "cc": [f"{actor_id}/followers"],
                "published": build.created_at,
                "object": build.model_version_id,
                "material": build.material,
                "machine": build.machine,
                "notes": build.notes,
            }
        )
        items.append(built_act.model_dump(by_alias=True, mode="json"))

    page_url = f"{built_url}?page=1"
    if not items:
        content = _empty_collection(built_url)
    else:
        content = OrderedCollectionPage(
            **{
                "@context": AP_CONTEXT,
                "id": page_url,
                "partOf": built_url,
                "totalItems": len(items),
                "first": None,
                "orderedItems": items,
                "next": None,
            }
        ).model_dump(by_alias=True)

    return JSONResponse(content=content, media_type=media_type)
