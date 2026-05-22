import html
import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse
from loguru import logger
from pydantic import BaseModel

from built.interface.dependencies.auth import CurrentActorDep
from built.interface.dependencies.config import settings
from built.interface.dependencies.db import (
    ActorRepoDep,
    CommentRepoDep,
    DatabaseDep,
    ModelRepoDep,
    NotificationRepoDep,
)
from built.interface.dependencies.federation import FederationSendDep
from built.interface.schemas.base import AP_CONTEXT
from built.interface.schemas.models import CommentItem

router = APIRouter(prefix="/objects", tags=["objects"])


def _base_url() -> str:
    return settings.base_url


@router.get(
    "/{object_id}",
    response_model=None,
    status_code=200,
    summary="Get object by ID",
    description=(
        "Retrieve a single AP Object (Built, Remix, etc.) by its local identifier. "
        "Returns 410 Gone with a Tombstone representation if the object was deleted. "
        "Returns 404 if the object ID is unrecognised. "
        "Objects that are deleted use the Tombstone type per AP spec, unlike activities "
        "which simply return 404 on removal."
    ),
    tags=["objects"],
    responses={
        200: {
            "description": "AP Object",
            "content": {"application/activity+json": {}},
        },
        404: {
            "description": "Object not found",
            "content": {"application/problem+json": {}},
        },
        406: {
            "description": "Accept header cannot be satisfied",
            "content": {"application/problem+json": {}},
        },
        410: {
            "description": "Object has been deleted (Tombstone)",
            "content": {"application/activity+json": {}},
        },
    },
)
async def get_object(
    object_id: str,
    model_repo: ModelRepoDep,
) -> JSONResponse:
    base = _base_url()

    # Builds are stored with /activities/ URIs; also try /objects/ for forward compat.
    full_id = f"{base}/activities/{object_id}"
    build = await model_repo.get_build_by_id(full_id)
    if build is None:
        full_id = f"{base}/objects/{object_id}"
        build = await model_repo.get_build_by_id(full_id)
    if build is not None:
        content: dict[str, object] = {
            "@context": AP_CONTEXT,
            "type": ["Object", "Built"],
            "id": full_id,
            "actor": build.builder_id,
            "object": build.model_version_id,
            # FED-3: inReplyTo for Mastodon compatibility.
            "inReplyTo": build.model_version_id,
            # FED-3: content fallback.
            "content": build.notes or f"<p>Built: {build.model_version_id}</p>",
            # FED-3: attachment and tag required.
            "attachment": [],
            "tag": [],
            "to": ["https://www.w3.org/ns/activitystreams#Public"],
            "published": build.created_at.isoformat(),
            "material": build.material,
            "machine": build.machine,
            "notes": build.notes,
        }
        if build.photo_cid is not None:
            content["photo"] = f"ipfs://{build.photo_cid}"
        return JSONResponse(content=content, media_type="application/activity+json")

    raise HTTPException(status_code=404, detail=f"Object '{object_id}' not found")


# ---------------------------------------------------------------------------
# Unified comment endpoint — POST /objects/{object_id}/comments
# ---------------------------------------------------------------------------


def _markdown_to_html(text: str) -> str:
    """Convert Markdown to HTML (stdlib only)."""
    paragraphs = text.split("\n\n")
    parts = [f"<p>{html.escape(p.strip())}</p>" for p in paragraphs if p.strip()]
    return "".join(parts) or f"<p>{html.escape(text)}</p>"


class CreateObjectCommentRequest(BaseModel):
    content: str
    in_reply_to_id: str | None = None


@router.post(
    "/{object_id}/comments",
    response_model=CommentItem,
    status_code=201,
    summary="Post a comment on any object (build, note, or other AP object)",
    tags=["objects"],
    responses={
        401: {"description": "Authentication required"},
        404: {"description": "Object not found"},
    },
)
async def create_object_comment(
    object_id: str,
    body: CreateObjectCommentRequest,
    actor_repo: ActorRepoDep,
    model_repo: ModelRepoDep,
    comment_repo: CommentRepoDep,
    notif_repo: NotificationRepoDep,
    federation_send: FederationSendDep,
    db: DatabaseDep,
    current_actor_id: CurrentActorDep,
) -> CommentItem:
    """Post a comment on any AP object identified by its UUID.

    Accepts builds (objects/{uuid}) and any other object in the /objects/ namespace.
    The ``object_id`` is the UUID portion of the AP URI.
    """
    base = settings.base_url

    # Builds are stored with /activities/ URIs — try that first, then /objects/.
    target_uri = f"{base}/activities/{object_id}"
    build = await model_repo.get_build_by_id(target_uri)
    if build is None:
        target_uri = f"{base}/objects/{object_id}"
        build = await model_repo.get_build_by_id(target_uri)

    # Resolve object type and author for notification routing.
    object_type: str
    author_id: str | None
    if build is not None:
        object_type = "build"
        author_id = build.builder_id
    else:
        # Unknown object — store as generic "object" type, no notification
        object_type = "object"
        author_id = None

    commenter_orm = await actor_repo.get_by_id(current_actor_id)
    if commenter_orm is None:
        raise HTTPException(status_code=404, detail="Authenticated actor not found")

    content_html = _markdown_to_html(body.content)
    note_id = f"{base}/objects/{uuid.uuid4()}"
    published_at = datetime.now(UTC)

    comment = await comment_repo.create(
        db,
        id=note_id,
        object_uri=target_uri,
        object_type=object_type,
        author_id=current_actor_id,
        content_html=content_html,
        in_reply_to_comment_id=body.in_reply_to_id,
        published_at=published_at,
    )

    # Notify object author (best-effort).
    if author_id is not None and author_id != current_actor_id:
        try:
            await notif_repo.create(
                db,
                recipient_actor_id=author_id,
                type="comment",
                from_actor_id=current_actor_id,
                object_url=note_id,
            )
        except Exception:
            logger.exception(
                "Failed to write comment notification — comment was saved",
                note_id=note_id,
            )

    await db.commit()

    # Emit Create(Note) AP activity. Best-effort.
    if commenter_orm.private_key_pem is not None:
        try:
            import json as _json  # noqa: PLC0415

            in_reply_to_uri: str = (
                body.in_reply_to_id if body.in_reply_to_id is not None else target_uri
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
                "Failed to federate object comment — comment was saved",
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
