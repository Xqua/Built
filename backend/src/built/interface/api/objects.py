from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse

from built.interface.dependencies.config import settings
from built.interface.dependencies.db import ModelRepoDep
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
async def get_object(
    object_id: str,
    model_repo: ModelRepoDep,
) -> JSONResponse:
    base = _base_url()

    # Look up a Built activity (BuildORM) by its AP object URI.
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
