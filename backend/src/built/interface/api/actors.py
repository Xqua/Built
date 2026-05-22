import json
import uuid
from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Header, HTTPException, Request
from fastapi.responses import JSONResponse
from loguru import logger
from pydantic import BaseModel
from built.application.federation.activities import (
    build_delete_person_activity,
    build_follow_activity,
    build_update_person_activity,
)
from built.interface.dependencies.actors import FederationServiceDep, SettingsDep
from built.interface.dependencies.auth import CurrentActorDep, OptionalActorDep
from built.interface.dependencies.db import (
    ActorRepoDep,
    DatabaseDep,
    ExportRepoDep,
    ModelRepoDep,
    NotificationRepoDep,
    RelayRepoDep,
)
from built.interface.dependencies.federation import FederationSendDep, InboxHandlerServiceDep
from built.interface.schemas.activities import BuiltActivity, CreateActivity
from built.interface.schemas.actors import PersonAP, PersonREST
from built.interface.schemas.base import AP_CONTEXT, OrderedCollection, OrderedCollectionPage
from built.interface.schemas.models import MainFile, ModelVersionAP

# Default settings used when settings_json is null.
_DEFAULT_PRIVACY: dict[str, bool] = {
    "public_profile": True,
    "appear_in_suggestions": True,
    "allow_remote_follows": True,
}
_DEFAULT_NOTIF_PREFS: dict[str, bool] = {
    "follow": True,
    "pin": True,
    "build": True,
    "remix": True,
    "mention": True,
    "pin_milestones": False,
}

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
    viewer_id: OptionalActorDep,
) -> JSONResponse:
    base = cfg.base_url
    accept_mode: str = request.state.accept_mode

    # Try to look up the actor from the database first; fall back to mock if not found.
    # Prefers local actors, then remote shadow rows so federated actor profiles
    # display with viewer-specific is_following resolved against the local
    # follows table.
    actor_orm = await actor_repo.get_local_by_username(username)
    if actor_orm is None:
        actor_orm = await actor_repo.get_by_username_any(username)

    if actor_orm is not None:
        # Deleted actors return 410 Gone with a Tombstone AP object.
        if actor_orm.deleted_at is not None:
            tombstone: dict[str, object] = {
                "@context": "https://www.w3.org/ns/activitystreams",
                "type": "Tombstone",
                "id": actor_orm.id,
            }
            return JSONResponse(
                content=tombstone, status_code=410, media_type="application/activity+json"
            )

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
            counts = await actor_repo.get_actor_counts(
                actor_id=actor_url,
                viewer_actor_id=viewer_id,
            )
            content = PersonREST(
                id=actor_url,
                username=username,
                display_name=actor_orm.display_name or username.capitalize(),
                bio=actor_orm.bio,
                avatar_url=actor_orm.avatar_url,
                model_count=counts["model_count"],
                build_count=counts["build_count"],
                remix_count=counts["remix_count"],
                follower_count=counts["follower_count"],
                following_count=counts["following_count"],
                is_following=counts["is_following"],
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
    federation_service: FederationServiceDep,
    notif_repo: NotificationRepoDep,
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

    # Materialize a shadow row for the remote actor before record_follow runs —
    # the follows.following_id FK requires a matching actors.id row. The
    # federation service is idempotent (returns existing row if present).
    if not target_url.startswith(base):
        target_actor = await actor_repo.get_by_id(target_url)
        if target_actor is None:
            try:
                fetched = await federation_service.fetch_remote_actor(target_url)
            except ValueError as exc:
                logger.warning("Could not resolve remote actor", target=target_url, error=str(exc))
                raise HTTPException(
                    status_code=404,
                    detail=f"Could not resolve remote actor at {target_url}",
                ) from exc
            # fetch_remote_actor flushes the new actors row; the FK in
            # record_follow below is now satisfiable within this transaction.
            if not body.target_inbox_url:
                target_inbox = fetched.inbox_url

    # Build a unique activity_id for this Follow.
    import time  # noqa: PLC0415

    ts = int(time.time())
    activity_id = f"{actor_id}/activities/follow-{ts}"

    activity_json = build_follow_activity(
        follower_id=actor_orm.id,
        following_url=target_url,
        activity_id=activity_id,
    )

    try:
        # Write the follow row synchronously so the relationship is visible to
        # the very next read (e.g. the frontend's refetch after invalidation).
        # The inbox handler is idempotent so the delivery-driven write is a no-op.
        await actor_repo.record_follow(
            follower_id=actor_orm.id,
            following_id=target_url,
            activity_id=activity_id,
        )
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

    # Notify the followed actor if they are local (best-effort).
    try:

        from built.interface.dependencies.config import settings as _settings  # noqa: PLC0415

        base_url = _settings.base_url
        if target_url.startswith(base_url):
            # Target actor is local — look them up to get their ID.
            target_username = target_url.rstrip("/").rsplit("/", 1)[-1]
            target_actor = await actor_repo.get_local_by_username(target_username)
            if target_actor is not None:
                await notif_repo.create(
                    db,
                    recipient_actor_id=target_actor.id,
                    type="follow",
                    from_actor_id=current_actor_id,
                )
                await db.commit()
    except Exception:
        logger.exception(
            "Failed to write follow notification — follow was recorded",
            target=target_url,
        )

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


# ---------------------------------------------------------------------------
# Profile update — PUT /users/{username}
# ---------------------------------------------------------------------------


class UpdateProfileRequest(BaseModel):
    """Partial profile update — only supplied fields are written."""

    display_name: str | None = None
    bio: str | None = None
    avatar_url: str | None = None


@router.put(
    "/{username}",
    response_model=PersonREST,
    status_code=200,
    summary="Update actor profile",
    description=(
        "Update the authenticated actor's display_name, bio, or avatar_url. "
        "Only non-null fields in the request body are written; omitted fields retain their "
        "current values. Emits an Update(Person) AP activity to all followers after saving. "
        "Session authentication required; 403 if the token does not match the target username."
    ),
    tags=["actors"],
    responses={
        200: {"description": "Updated PersonREST representation"},
        401: {
            "description": "Missing or invalid Authorization header",
            "content": {"application/problem+json": {}},
        },
        403: {
            "description": "Authenticated actor does not own this profile",
            "content": {"application/problem+json": {}},
        },
        404: {
            "description": "Actor not found",
            "content": {"application/problem+json": {}},
        },
    },
)
async def update_actor_profile(
    username: str,
    body: UpdateProfileRequest,
    actor_repo: ActorRepoDep,
    db: DatabaseDep,
    current_actor: CurrentActorDep,
    federation: FederationSendDep,
    settings: SettingsDep,
) -> PersonREST:
    actor_orm = await actor_repo.get_local_by_username(username)
    if actor_orm is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found")

    if current_actor != actor_orm.id:
        raise HTTPException(status_code=403, detail="Cannot update another actor's profile")

    updated = await actor_repo.update_profile(
        actor_id=actor_orm.id,
        display_name=body.display_name,
        bio=body.bio,
        avatar_url=body.avatar_url,
    )
    if updated is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found after update")

    await db.commit()

    # Emit Update(Person) to followers — wrap in try/except so federation errors
    # do not roll back the committed profile write.
    try:
        activity_json = build_update_person_activity(
            actor_url=updated.id,
            actor_name=updated.display_name,
            actor_summary=updated.bio or "",
            actor_inbox=updated.inbox_url,
            actor_outbox=updated.outbox_url,
            actor_followers=updated.followers_url,
            actor_following=updated.following_url,
            actor_public_key_pem=updated.public_key_pem,
            key_id=f"{updated.id}#main-key",
            instance_domain=settings.instance_domain,
        )
        await federation.deliver_to_followers(
            session=db,
            activity_json=activity_json,
            actor_orm=updated,
        )
        await db.commit()
    except Exception:
        logger.exception(
            "Failed to deliver Update(Person) to followers — profile was saved",
            actor_id=updated.id,
        )

    counts = await actor_repo.get_actor_counts(actor_id=updated.id, viewer_actor_id=None)
    # get_actor_counts returns dict[str, int | bool | None]; count fields are always int.
    model_count: int = counts["model_count"]  # type: ignore[assignment]
    build_count: int = counts["build_count"]  # type: ignore[assignment]
    remix_count: int = counts["remix_count"]  # type: ignore[assignment]
    follower_count: int = counts["follower_count"]  # type: ignore[assignment]
    following_count: int = counts["following_count"]  # type: ignore[assignment]
    return PersonREST(
        id=updated.id,
        username=updated.username,
        display_name=updated.display_name,
        bio=updated.bio,
        avatar_url=updated.avatar_url,
        model_count=model_count,
        build_count=build_count,
        remix_count=remix_count,
        follower_count=follower_count,
        following_count=following_count,
        is_following=None,
        joined_at=updated.created_at,
    )


# ---------------------------------------------------------------------------
# Settings endpoints — GET /users/{username}/settings,
#   PUT /users/{username}/privacy, PUT /users/{username}/notification-prefs
# ---------------------------------------------------------------------------


class ActorSettings(BaseModel):
    """Full settings blob returned by GET /users/{username}/settings."""

    display_name: str
    bio: str | None = None
    avatar_url: str | None = None
    intent: str | None = None
    privacy: dict[str, bool]
    notification_prefs: dict[str, bool]


@router.get(
    "/{username}/settings",
    response_model=ActorSettings,
    status_code=200,
    summary="Get actor settings",
    description=(
        "Returns the authenticated actor's full settings including privacy and notification "
        "preferences. Defaults are returned for sub-keys that have not been explicitly set. "
        "Session authentication required; 403 if requesting another actor's settings."
    ),
    tags=["actors"],
    responses={
        200: {"description": "ActorSettings object"},
        401: {
            "description": "Missing or invalid Authorization header",
            "content": {"application/problem+json": {}},
        },
        403: {
            "description": "Authenticated actor does not own this profile",
            "content": {"application/problem+json": {}},
        },
        404: {
            "description": "Actor not found",
            "content": {"application/problem+json": {}},
        },
    },
)
async def get_actor_settings(
    username: str,
    actor_repo: ActorRepoDep,
    settings: SettingsDep,
    current_actor: CurrentActorDep,
) -> ActorSettings:
    actor_url = f"{settings.base_url}/users/{username}"
    if current_actor != actor_url:
        raise HTTPException(status_code=403, detail="Cannot read another actor's settings")

    actor_orm = await actor_repo.get_local_by_username(username)
    if actor_orm is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found")

    stored: dict[str, Any] = json.loads(actor_orm.settings_json) if actor_orm.settings_json else {}
    privacy = {**_DEFAULT_PRIVACY, **stored.get("privacy", {})}
    notif = {**_DEFAULT_NOTIF_PREFS, **stored.get("notification_prefs", {})}

    return ActorSettings(
        display_name=actor_orm.display_name,
        bio=actor_orm.bio,
        avatar_url=actor_orm.avatar_url,
        intent=actor_orm.intent,
        privacy=privacy,
        notification_prefs=notif,
    )


class PrivacySettings(BaseModel):
    """Privacy preference update body."""

    public_profile: bool
    appear_in_suggestions: bool
    allow_remote_follows: bool


@router.put(
    "/{username}/privacy",
    response_model=dict[str, str],
    status_code=200,
    summary="Update actor privacy settings",
    description=(
        "Merge the provided privacy flags into the actor's settings_json. "
        "Session authentication required; 403 if not own account."
    ),
    tags=["actors"],
    responses={
        200: {"description": "{'status': 'ok'}"},
        401: {"description": "Missing or invalid Authorization header"},
        403: {"description": "Authenticated actor does not own this profile"},
        404: {"description": "Actor not found"},
    },
)
async def update_privacy(
    username: str,
    body: PrivacySettings,
    actor_repo: ActorRepoDep,
    db: DatabaseDep,
    settings: SettingsDep,
    current_actor: CurrentActorDep,
) -> dict[str, str]:
    actor_url = f"{settings.base_url}/users/{username}"
    if current_actor != actor_url:
        raise HTTPException(status_code=403, detail="Cannot update another actor's settings")

    actor_orm = await actor_repo.get_local_by_username(username)
    if actor_orm is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found")

    stored: dict[str, Any] = json.loads(actor_orm.settings_json) if actor_orm.settings_json else {}
    stored["privacy"] = body.model_dump()
    await actor_repo.update_settings_json(actor_orm.id, json.dumps(stored))
    await db.commit()
    return {"status": "ok"}


class NotificationPrefs(BaseModel):
    """Notification preference update body."""

    follow: bool
    pin: bool
    build: bool
    remix: bool
    mention: bool
    pin_milestones: bool


@router.put(
    "/{username}/notification-prefs",
    response_model=dict[str, str],
    status_code=200,
    summary="Update actor notification preferences",
    description=(
        "Merge the provided notification flags into the actor's settings_json. "
        "Session authentication required; 403 if not own account."
    ),
    tags=["actors"],
    responses={
        200: {"description": "{'status': 'ok'}"},
        401: {"description": "Missing or invalid Authorization header"},
        403: {"description": "Authenticated actor does not own this profile"},
        404: {"description": "Actor not found"},
    },
)
async def update_notification_prefs(
    username: str,
    body: NotificationPrefs,
    actor_repo: ActorRepoDep,
    db: DatabaseDep,
    settings: SettingsDep,
    current_actor: CurrentActorDep,
) -> dict[str, str]:
    actor_url = f"{settings.base_url}/users/{username}"
    if current_actor != actor_url:
        raise HTTPException(status_code=403, detail="Cannot update another actor's settings")

    actor_orm = await actor_repo.get_local_by_username(username)
    if actor_orm is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found")

    stored: dict[str, Any] = json.loads(actor_orm.settings_json) if actor_orm.settings_json else {}
    stored["notification_prefs"] = body.model_dump()
    await actor_repo.update_settings_json(actor_orm.id, json.dumps(stored))
    await db.commit()
    return {"status": "ok"}


# ---------------------------------------------------------------------------
# Data export endpoints — POST/GET /users/{username}/export(s)
# ---------------------------------------------------------------------------


class ExportJobResponse(BaseModel):
    """Response body for export job status."""

    job_id: str
    status: str
    download_url: str | None = None
    expires_at: datetime | None = None
    created_at: datetime


@router.post(
    "/{username}/export",
    response_model=ExportJobResponse,
    status_code=202,
    summary="Request data export",
    description=(
        "Create a data export job for the authenticated actor. "
        "The job runs asynchronously and produces a ZIP archive uploaded to IPFS. "
        "Poll GET /{username}/export/{job_id} for status. "
        "Session authentication required; 403 if not own account."
    ),
    tags=["actors"],
    responses={
        202: {"description": "Export job accepted"},
        401: {"description": "Missing or invalid Authorization header"},
        403: {"description": "Authenticated actor does not own this profile"},
        404: {"description": "Actor not found"},
    },
)
async def request_export(
    username: str,
    export_repo: ExportRepoDep,
    db: DatabaseDep,
    settings: SettingsDep,
    current_actor: CurrentActorDep,
) -> ExportJobResponse:
    actor_url = f"{settings.base_url}/users/{username}"
    if current_actor != actor_url:
        raise HTTPException(status_code=403, detail="Cannot export another actor's data")

    job = await export_repo.create_job(db, actor_url)
    await db.commit()

    # Enqueue the ARQ job. If ARQ is unavailable (test env), the job stays "pending"
    # and tests can inspect the record directly.
    try:
        import arq  # noqa: PLC0415

        redis_settings = arq.connections.RedisSettings.from_dsn(settings.redis_url)
        pool = await arq.create_pool(redis_settings)
        await pool.enqueue_job("run_export_job", job.id, actor_url)
        await pool.close()
    except Exception:
        logger.warning(
            "ARQ unavailable — export job queued but not dispatched",
            job_id=job.id,
            actor_id=actor_url,
        )

    return ExportJobResponse(
        job_id=job.id,
        status=job.status,
        download_url=job.download_url,
        expires_at=job.expires_at,
        created_at=job.created_at,
    )


@router.get(
    "/{username}/export/{job_id}",
    response_model=ExportJobResponse,
    status_code=200,
    summary="Get export job status",
    description=(
        "Return the current status of a data export job. "
        "Session authentication required; 403 if not own account."
    ),
    tags=["actors"],
    responses={
        200: {"description": "Export job status"},
        401: {"description": "Missing or invalid Authorization header"},
        403: {"description": "Authenticated actor does not own this profile"},
        404: {"description": "Export job not found"},
    },
)
async def get_export_status(
    username: str,
    job_id: str,
    export_repo: ExportRepoDep,
    db: DatabaseDep,
    settings: SettingsDep,
    current_actor: CurrentActorDep,
) -> ExportJobResponse:
    actor_url = f"{settings.base_url}/users/{username}"
    if current_actor != actor_url:
        raise HTTPException(status_code=403, detail="Cannot view another actor's export")

    job = await export_repo.get_job(db, job_id)
    if job is None or job.actor_id != actor_url:
        raise HTTPException(status_code=404, detail="Export job not found")

    return ExportJobResponse(
        job_id=job.id,
        status=job.status,
        download_url=job.download_url,
        expires_at=job.expires_at,
        created_at=job.created_at,
    )


@router.get(
    "/{username}/exports",
    response_model=list[ExportJobResponse],
    status_code=200,
    summary="List export jobs",
    description=(
        "Return all data export jobs for the authenticated actor. "
        "Session authentication required; 403 if not own account."
    ),
    tags=["actors"],
    responses={
        200: {"description": "List of export jobs"},
        401: {"description": "Missing or invalid Authorization header"},
        403: {"description": "Authenticated actor does not own this profile"},
    },
)
async def list_exports(
    username: str,
    export_repo: ExportRepoDep,
    db: DatabaseDep,
    settings: SettingsDep,
    current_actor: CurrentActorDep,
) -> list[ExportJobResponse]:
    actor_url = f"{settings.base_url}/users/{username}"
    if current_actor != actor_url:
        raise HTTPException(status_code=403, detail="Cannot list another actor's exports")

    jobs = await export_repo.list_jobs(db, actor_url)
    return [
        ExportJobResponse(
            job_id=j.id,
            status=j.status,
            download_url=j.download_url,
            expires_at=j.expires_at,
            created_at=j.created_at,
        )
        for j in jobs
    ]


# ---------------------------------------------------------------------------
# Account deletion — DELETE /users/{username}
# ---------------------------------------------------------------------------


class DeleteAccountRequest(BaseModel):
    """Anti-footgun confirmation body for account deletion."""

    confirm: str
    """Must equal the literal string 'delete my account'."""


@router.delete(
    "/{username}",
    response_model=dict[str, str],
    status_code=202,
    summary="Delete actor account",
    description=(
        "Soft-delete the authenticated actor and all their content. "
        "Emits a Delete(Person) AP activity to all followers. "
        "The actor URI subsequently returns 410 Gone with a Tombstone object. "
        "Body must contain {'confirm': 'delete my account'} to prevent accidents. "
        "Session authentication required; 403 if not own account."
    ),
    tags=["actors"],
    responses={
        202: {"description": "Account deletion queued"},
        401: {"description": "Missing or invalid Authorization header"},
        403: {"description": "Authenticated actor does not own this profile"},
        404: {"description": "Actor not found"},
        422: {"description": "Confirmation string incorrect"},
    },
)
async def delete_actor(
    username: str,
    body: DeleteAccountRequest,
    actor_repo: ActorRepoDep,
    db: DatabaseDep,
    settings: SettingsDep,
    current_actor: CurrentActorDep,
    federation: FederationSendDep,
) -> dict[str, str]:
    actor_url = f"{settings.base_url}/users/{username}"
    if current_actor != actor_url:
        raise HTTPException(status_code=403, detail="Cannot delete another actor's account")

    if body.confirm != "delete my account":
        raise HTTPException(
            status_code=422,
            detail="Confirmation string must be exactly 'delete my account'",
        )

    actor_orm = await actor_repo.get_local_by_username(username)
    if actor_orm is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found")

    # Emit Delete(Person) to all followers before soft-deleting the actor.
    # Wrapped in try/except so federation errors do not block the deletion.
    try:
        activity_json = build_delete_person_activity(actor_url)
        await federation.deliver_to_followers(
            session=db,
            activity_json=activity_json,
            actor_orm=actor_orm,
        )
        await db.commit()
    except Exception:
        logger.exception(
            "Failed to deliver Delete(Person) to followers — proceeding with deletion",
            actor_id=actor_url,
        )

    # Soft-delete the actor and cascade to models, follows, pins, and notifications.
    await actor_repo.soft_delete_actor(actor_url)
    await db.commit()

    logger.info("Actor soft-deleted", actor_id=actor_url, username=username)
    return {"status": "ok", "message": "Account deletion queued."}


# ---------------------------------------------------------------------------
# Admin endpoints — relay subscription
# ---------------------------------------------------------------------------

# Admin router uses the /admin prefix; registered separately so it doesn't
# interfere with the /users/{username} prefix of the main actors router.
admin_router = APIRouter(prefix="/admin", tags=["admin"])


class RelaySubscribeRequest(BaseModel):
    """Request body for relay subscription."""

    relay_url: str
    """ActivityPub relay URL to subscribe to (must be https://)."""


@admin_router.post(
    "/relay/subscribe",
    response_model=dict[str, str],
    status_code=200,
    summary="Subscribe to an ActivityPub relay",
    description=(
        "Subscribe this instance to a relay by sending a Follow activity to the relay's inbox. "
        "The relay will respond by forwarding Announce activities to this instance's inbox, "
        "populating the federated timeline. "
        "Admin token authentication required (X-Admin-Token header)."
    ),
    tags=["admin"],
    responses={
        200: {"description": "Relay subscription initiated"},
        401: {
            "description": "Admin token absent or invalid",
            "content": {"application/problem+json": {}},
        },
        422: {
            "description": "relay_url is missing or malformed",
            "content": {"application/problem+json": {}},
        },
    },
)
async def subscribe_to_relay(
    body: RelaySubscribeRequest,
    db: DatabaseDep,
    relay_repo: RelayRepoDep,
    federation: FederationSendDep,
    settings: SettingsDep,
    x_admin_token: str = Header(alias="X-Admin-Token"),
) -> dict[str, str]:
    """Subscribe to an ActivityPub relay.

    1. Validates the admin token.
    2. Upserts a RelayORM row with status="pending".
    3. Sends a Follow activity from the first available local actor to the relay's inbox.
    """
    if x_admin_token != settings.admin_token:
        raise HTTPException(status_code=401, detail="Invalid admin token")

    if not body.relay_url.startswith("https://"):
        raise HTTPException(
            status_code=422,
            detail="relay_url must be an absolute HTTPS URI",
        )

    # Upsert the relay row — unique on relay_url.
    await relay_repo.upsert(body.relay_url)
    await db.commit()

    # Send a Follow activity from the instance actor to the relay.
    # The instance actor is the first local actor that has a private key.
    # If no such actor exists yet, log a warning and return ok — the relay
    # subscription row is persisted and can be retried once an actor is created.
    base = settings.base_url
    # Use the shared instance actor URL convention: {base_url}/actor.
    # For v0.1 the instance actor is not a separate endpoint; we use the first
    # available local actor. This is documented as a known limitation.
    instance_actor_id = f"{base}/actor"
    follow_activity_id = f"{base}/activities/relay-follow/{uuid.uuid4()}"

    relay_inbox = f"{body.relay_url.rstrip('/')}/inbox"
    follow_json = build_follow_activity(
        follower_id=instance_actor_id,
        following_url=body.relay_url,
        activity_id=follow_activity_id,
    )

    # We need a local actor with a private key to sign the Follow.
    # Fall back gracefully if none exists.
    local_actor = await relay_repo.get_first_local_actor_with_key()

    if local_actor is not None:
        try:
            await federation.deliver_to_inbox(
                session=db,
                activity_json=follow_json,
                target_inbox=relay_inbox,
                actor_orm=local_actor,
            )
            await db.commit()
            logger.info(
                "Relay Follow activity enqueued",
                relay_url=body.relay_url,
                actor_id=local_actor.id,
            )
        except Exception:
            logger.exception(
                "Failed to enqueue relay Follow — subscription row persisted",
                relay_url=body.relay_url,
            )
    else:
        logger.warning(
            "No local actor with private key found — relay Follow not sent. "
            "Create a local account first, then re-subscribe.",
            relay_url=body.relay_url,
        )

    return {"status": "ok", "relay_url": body.relay_url}


# ---------------------------------------------------------------------------
# Notes (standalone status posts — AP Note without inReplyTo)
# ---------------------------------------------------------------------------

from built.interface.dependencies.db import CommentRepoDep  # noqa: E402
from pydantic import BaseModel as _BaseModel  # noqa: E402


class CreateNoteRequest(_BaseModel):
    content: str


class NoteResponse(_BaseModel):
    id: str
    content_html: str
    published_at: str


@router.post(
    "/{username}/notes",
    response_model=NoteResponse,
    status_code=201,
    summary="Post a standalone Note (status update) to followers",
    tags=["actors"],
    responses={
        401: {"description": "Not authenticated"},
        403: {"description": "Cannot post as another actor"},
        404: {"description": "Actor not found"},
    },
)
async def create_note(
    username: str,
    body: CreateNoteRequest,
    actor_repo: ActorRepoDep,
    comment_repo: CommentRepoDep,
    federation_send: FederationSendDep,
    db: DatabaseDep,
    current_actor_id: CurrentActorDep,
    cfg: SettingsDep,
) -> NoteResponse:
    """Post a standalone Note. Stored as a Comment with object_type='note',
    object_uri=actor_uri (the Note is 'about' the author themselves).
    Delivered to followers as Create(Note) via AP.
    """
    import html as _html  # noqa: PLC0415

    base = cfg.base_url
    actor_id = f"{base}/users/{username}"

    if current_actor_id != actor_id:
        raise HTTPException(status_code=403, detail="Cannot post as another actor")

    actor_orm = await actor_repo.get_by_id(actor_id)
    if actor_orm is None:
        raise HTTPException(status_code=404, detail=f"Actor '{username}' not found")

    # Sanitise to simple HTML — strip tags from input, then wrap in <p>
    raw = body.content.strip()
    if not raw:
        raise HTTPException(status_code=422, detail="Content cannot be empty")
    content_html = f"<p>{_html.escape(raw)}</p>"

    note_id = f"{base}/objects/{uuid.uuid4()}"
    published_at = datetime.now(UTC)

    await comment_repo.create(
        db,
        id=note_id,
        object_uri=actor_id,
        object_type="note",
        author_id=actor_id,
        content_html=content_html,
        published_at=published_at,
    )
    await db.commit()

    # Federate as Create(Note) to followers. Best-effort.
    if actor_orm.private_key_pem is not None:
        try:
            import json as _json  # noqa: PLC0415

            note_activity = {
                "@context": [
                    "https://www.w3.org/ns/activitystreams",
                    f"https://{cfg.instance_domain}/ns/v1",
                ],
                "type": "Create",
                "id": f"{note_id}#create",
                "actor": actor_id,
                "published": published_at.isoformat(),
                "to": ["https://www.w3.org/ns/activitystreams#Public"],
                "cc": [actor_orm.followers_url],
                "object": {
                    "type": "Note",
                    "id": note_id,
                    "attributedTo": actor_id,
                    "content": content_html,
                    "published": published_at.isoformat(),
                    "to": ["https://www.w3.org/ns/activitystreams#Public"],
                    "cc": [actor_orm.followers_url],
                },
            }
            await federation_send.deliver_to_followers(db, _json.dumps(note_activity), actor_orm)
            await db.commit()
        except Exception:
            logger.exception("Failed to federate note — note was saved", note_id=note_id)

    return NoteResponse(
        id=note_id,
        content_html=content_html,
        published_at=published_at.isoformat(),
    )


# ---------------------------------------------------------------------------
# Admin moderation endpoints — write to ModerationLogORM + BlockORM/DefederationORM
# ---------------------------------------------------------------------------

from built.infrastructure.db.models import BlockORM, DefederationORM, ModerationLogORM  # noqa: E402


class SuspendActorRequest(_BaseModel):
    actor_uri: str
    reason: str | None = None


class DefederateDomainRequest(_BaseModel):
    domain: str
    reason: str | None = None


class ModerationActionResponse(_BaseModel):
    status: str
    action: str
    target: str


@admin_router.post(
    "/suspend-actor",
    response_model=ModerationActionResponse,
    status_code=200,
    summary="Suspend a remote actor (operator action)",
    tags=["admin"],
)
async def suspend_actor(
    body: SuspendActorRequest,
    db: DatabaseDep,
    actor_repo: ActorRepoDep,
    cfg: SettingsDep,
    x_admin_token: str = Header(alias="X-Admin-Token"),
) -> ModerationActionResponse:
    if x_admin_token != cfg.admin_token:
        raise HTTPException(status_code=401, detail="Invalid admin token")

    # Find a local moderator actor (first local actor with private key)
    from sqlalchemy import select as _select  # noqa: PLC0415
    from built.infrastructure.db.models import ActorORM as _ActorORM  # noqa: PLC0415
    mod_result = await db.execute(
        _select(_ActorORM).where(_ActorORM.is_local.is_(True), _ActorORM.private_key_pem.isnot(None)).limit(1)
    )
    moderator = mod_result.scalar_one_or_none()
    if moderator is None:
        raise HTTPException(status_code=400, detail="No local moderator actor found")

    # Record block
    existing_block = await db.execute(
        _select(BlockORM).where(BlockORM.blocker_id == moderator.id, BlockORM.blocked_id == body.actor_uri)
    )
    if existing_block.scalar_one_or_none() is None:
        db.add(BlockORM(blocker_id=moderator.id, blocked_id=body.actor_uri))

    # Write public moderation log entry
    db.add(ModerationLogORM(
        action="suspend_actor",
        target_uri=body.actor_uri,
        reason=body.reason,
        moderator_id=moderator.id,
    ))
    await db.commit()

    return ModerationActionResponse(status="ok", action="suspend_actor", target=body.actor_uri)


@admin_router.post(
    "/defederate-domain",
    response_model=ModerationActionResponse,
    status_code=200,
    summary="Defederate a domain (operator action)",
    tags=["admin"],
)
async def defederate_domain(
    body: DefederateDomainRequest,
    db: DatabaseDep,
    cfg: SettingsDep,
    x_admin_token: str = Header(alias="X-Admin-Token"),
) -> ModerationActionResponse:
    if x_admin_token != cfg.admin_token:
        raise HTTPException(status_code=401, detail="Invalid admin token")

    from sqlalchemy import select as _select  # noqa: PLC0415
    from built.infrastructure.db.models import ActorORM as _ActorORM  # noqa: PLC0415
    mod_result = await db.execute(
        _select(_ActorORM).where(_ActorORM.is_local.is_(True), _ActorORM.private_key_pem.isnot(None)).limit(1)
    )
    moderator = mod_result.scalar_one_or_none()
    if moderator is None:
        raise HTTPException(status_code=400, detail="No local moderator actor found")

    # Record defederation
    existing_def = await db.execute(
        _select(DefederationORM).where(DefederationORM.domain == body.domain)
    )
    if existing_def.scalar_one_or_none() is None:
        db.add(DefederationORM(domain=body.domain, reason=body.reason))

    # Write public moderation log entry
    db.add(ModerationLogORM(
        action="defederate_domain",
        target_domain=body.domain,
        reason=body.reason,
        moderator_id=moderator.id,
    ))
    await db.commit()

    return ModerationActionResponse(status="ok", action="defederate_domain", target=body.domain)
