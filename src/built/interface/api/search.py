from typing import Annotated

from fastapi import APIRouter, Query, Request
from fastapi.responses import JSONResponse

from built.interface.dependencies.config import settings
from built.interface.schemas.base import AP_CONTEXT, OrderedCollection
from built.interface.schemas.search import SearchResponse

router = APIRouter(prefix="/search", tags=["search"])


def _base_url() -> str:
    return settings.base_url


@router.get(
    "",
    response_model=None,
    status_code=200,
    summary="Search models",
    description=(
        "Full-text search over model objects — both local and federated cached models. "
        "Under AP (application/activity+json), returns an OrderedCollection or "
        "OrderedCollectionPage whose orderedItems are Model objects. "
        "Under REST (application/json), returns a flat pagination envelope. "
        "Filters: format (exact match against file format), license (SPDX identifier), "
        "instance ('local' to restrict to this instance only, omit for all). "
        "Pagination is cursor-based — pass cursor from next_cursor/prev_cursor. "
        "page_size is clamped to 100 maximum."
    ),
    tags=["search"],
    responses={
        200: {
            "description": "Search results (AP or REST based on Accept header)",
            "content": {
                "application/activity+json": {},
                "application/json": {},
            },
        },
        406: {
            "description": "Accept header cannot be satisfied",
            "content": {"application/problem+json": {}},
        },
        422: {
            "description": "Missing required query parameter",
            "content": {"application/problem+json": {}},
        },
    },
)
async def search(
    request: Request,
    q: Annotated[
        str,
        Query(description="Full-text search query over model name, description, and tags"),
    ],
    format: Annotated[
        str | None,
        Query(description="Filter by file format (e.g. FCStd, OpenSCAD, STL). Exact match."),
    ] = None,
    license: Annotated[
        str | None,
        Query(description="Filter by SPDX license identifier (e.g. CC-BY-4.0). Exact match."),
    ] = None,
    instance: Annotated[
        str | None,
        Query(description="Pass 'local' to restrict to models originating from this instance."),
    ] = None,
    cursor: Annotated[
        str | None,
        Query(description="Opaque pagination cursor from a previous response."),
    ] = None,
    page_size: Annotated[
        int,
        Query(description="Items per page. Default 20, maximum 100.", ge=1, le=100),
    ] = 20,
) -> JSONResponse:
    base = _base_url()
    accept_mode: str = request.state.accept_mode

    if accept_mode == "ap":
        # AP response: OrderedCollection (no cursor) or OrderedCollectionPage (with cursor).
        collection_url = f"{base}/search?q={q}"
        content = OrderedCollection(
            **{
                "@context": AP_CONTEXT,
                "id": collection_url,
                "totalItems": 0,
                "first": None,
            }
        ).model_dump(by_alias=True)
        media_type = "application/activity+json"
    else:
        content = SearchResponse(
            query=q,
            total=0,
            results=[],
            next_cursor=None,
        ).model_dump(by_alias=True)
        media_type = "application/json"

    return JSONResponse(content=content, media_type=media_type)
