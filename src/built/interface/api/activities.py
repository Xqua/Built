from datetime import UTC, datetime

from fastapi import APIRouter
from fastapi.responses import JSONResponse

from built.interface.dependencies.config import settings
from built.interface.schemas.base import AP_CONTEXT
from built.interface.schemas.models import MainFile, ModelVersionAP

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
async def get_activity(activity_id: str) -> JSONResponse:
    base = _base_url()
    actor_url = f"{base}/users/leo"
    model_url = f"{base}/users/leo/parametric-bracket"

    mock_object = ModelVersionAP(
        **{
            "@context": AP_CONTEXT,
            "id": f"{model_url}/v/1",
            "url": model_url,
            "name": "Parametric Bracket",
            "attributedTo": actor_url,
            "published": datetime(2026, 3, 1, 12, 0, 0, tzinfo=UTC),
            "to": ["https://www.w3.org/ns/activitystreams#Public"],
            "cc": [f"{actor_url}/followers"],
            "content": (
                "<p><strong>Parametric Bracket</strong> · FCStd · CC-BY-4.0</p>"
                "<p>Fully parametric shelf bracket.</p>"
            ),
            "summary": "Fully parametric shelf bracket for FreeCAD.",
            "license": "CC-BY-4.0",
            "format": "FCStd",
            "version": 1,
            "mainFile": MainFile(
                href="ipfs://bafybeigdyrzt5sfp7udm7hu76uh7y26nf3efuylqabf3oclgtqy55fbzdi",
                mediaType="application/octet-stream",
                fileSize=204800,
                contentHash=(
                    "sha256:e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855"
                ),
            ).model_dump(by_alias=True),
            "thumbnail": None,
            "mirrors": [],
            "parameters": None,
            "tag": [],
            "attachment": [],
            "derivedFrom": None,
        }
    )

    content = {
        "@context": AP_CONTEXT,
        "type": "Create",
        "id": f"{base}/activities/{activity_id}",
        "actor": actor_url,
        "to": ["https://www.w3.org/ns/activitystreams#Public"],
        "cc": [f"{actor_url}/followers"],
        "published": datetime(2026, 3, 1, 12, 0, 0, tzinfo=UTC).isoformat(),
        "object": mock_object.model_dump(by_alias=True),
    }

    return JSONResponse(content=content, media_type="application/activity+json")
