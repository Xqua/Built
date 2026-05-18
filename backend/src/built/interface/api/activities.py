import json

from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse

from built.interface.dependencies.config import settings
from built.interface.dependencies.db import InboxRepoDep, ModelRepoDep

router = APIRouter(prefix="/activities", tags=["activities"])


def _base_url() -> str:
    return settings.base_url


@router.get(
    "/{activity_id}",
    response_model=None,
    status_code=200,
    summary="Get activity by ID",
    description=(
        "Retrieve a single Activity by its local numeric or UUID identifier. "
        "Returns a Create activity object in AP JSON-LD format. "
        "Returns 404 if the activity does not exist or has been removed. "
        "Activities are never Tombstoned — once removed they return 404, not 410."
    ),
    tags=["activities"],
    responses={
        200: {
            "description": "Activity object",
            "content": {"application/activity+json": {}},
        },
        404: {
            "description": "Activity not found",
            "content": {"application/problem+json": {}},
        },
        406: {
            "description": "Accept header cannot be satisfied",
            "content": {"application/problem+json": {}},
        },
    },
)
async def get_activity(
    activity_id: str,
    inbox_repo: InboxRepoDep,
    model_repo: ModelRepoDep,
) -> JSONResponse:
    base = _base_url()

    # Attempt to locate activity in the inbox (received AP activities).
    # The activity_id path param is just the local identifier segment; reconstruct
    # candidate full URIs using the common patterns stored in the DB.
    candidate_ids = [
        f"{base}/activities/{activity_id}",
        f"{base}/activities/create/{activity_id}",
        f"{base}/activities/pin/{activity_id}",
        f"{base}/activities/mirror/{activity_id}",
    ]
    for candidate in candidate_ids:
        item = await inbox_repo.get_by_activity_id(candidate)
        if item is not None:
            # Return the raw stored JSON — it was already a valid AP activity.
            try:
                content = json.loads(item.raw_json)
            except Exception as exc:
                raise HTTPException(
                    status_code=500, detail="Stored activity JSON is invalid"
                ) from exc
            return JSONResponse(content=content, media_type="application/activity+json")

    # Attempt to locate a BuildORM (Built activity) by its activity ID.
    build = await model_repo.get_build_by_id(f"{base}/activities/{activity_id}")
    if build is not None:
        content = {
            "@context": [
                "https://www.w3.org/ns/activitystreams",
                f"https://{settings.instance_domain}/ns/v1",
            ],
            "type": ["Object", "Built"],
            "id": build.id,
            "actor": build.builder_id,
            "object": build.model_version_id,
            "inReplyTo": build.model_version_id,
            "content": build.notes or f"<p>Built: {build.model_version_id}</p>",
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

    raise HTTPException(status_code=404, detail=f"Activity '{activity_id}' not found")
