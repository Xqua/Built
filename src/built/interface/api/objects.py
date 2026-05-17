from datetime import UTC, datetime

from fastapi import APIRouter
from fastapi.responses import JSONResponse

from built.interface.dependencies.config import settings
from built.interface.schemas.base import AP_CONTEXT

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
async def get_object(object_id: str) -> JSONResponse:
    base = _base_url()
    actor_url = f"{base}/users/leo"
    model_url = f"{base}/users/leo/parametric-bracket"

    # Stub: always returns a mock BuiltActivity object.
    content = {
        "@context": AP_CONTEXT,
        "type": ["Object", "Built"],
        "id": f"{base}/objects/{object_id}",
        "actor": actor_url,
        "to": ["https://www.w3.org/ns/activitystreams#Public"],
        "cc": [f"{actor_url}/followers"],
        "published": datetime(2026, 4, 10, 9, 30, 0, tzinfo=UTC).isoformat(),
        "object": model_url,
        # inReplyTo + content + attachment + tag required for Mastodon fallback — see api-design §8.
        "inReplyTo": model_url,
        "content": "<p>Built the parametric L-bracket in PLA on a Prusa MK4.</p>",
        "attachment": [
            {
                "type": "Image",
                "mediaType": "image/png",
                "url": f"{base}/files/placeholder-build-photo.png",
            },
        ],
        "tag": [{"type": "Hashtag", "name": "#built", "href": f"{base}/tags/built"}],
        "material": "PLA",
        "machine": "Prusa MK4",
        "notes": "First successful print at 0.2mm layer height.",
        "photo": None,
    }

    return JSONResponse(content=content, media_type="application/activity+json")
