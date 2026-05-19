import base64
from typing import Annotated

from fastapi import APIRouter, Query, Request
from fastapi.responses import JSONResponse

from built.interface.dependencies.actors import SettingsDep
from built.interface.dependencies.db import ModelRepoDep
from built.interface.schemas.base import AP_CONTEXT, OrderedCollection, OrderedCollectionPage
from built.interface.schemas.models import ModelFormat
from built.interface.schemas.search import SearchResponse, SearchResultItem

# Formats stored by federated models may not match the strict ModelFormat literal.
# Use this fallback when an unknown format string is encountered in the DB.
_FORMAT_FALLBACK: ModelFormat = "FCStd"
_KNOWN_FORMATS: frozenset[str] = frozenset(["FCStd", "OpenSCAD", "CadQuery", "Build123d", "KiCad"])


def _safe_format(fmt: str) -> ModelFormat:
    return fmt if fmt in _KNOWN_FORMATS else _FORMAT_FALLBACK  # type: ignore[return-value]


router = APIRouter(prefix="/search", tags=["search"])


def _encode_cursor(ts_iso: str, row_id: str) -> str:
    raw = f"{ts_iso}|{row_id}"
    return base64.urlsafe_b64encode(raw.encode()).decode()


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
    model_repo: ModelRepoDep,
    cfg: SettingsDep,
    q: Annotated[
        str | None,
        Query(description="Full-text search query. Omit or leave empty to browse recent models."),
    ] = None,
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
    base = cfg.base_url
    accept_mode: str = request.state.accept_mode

    # Fetch one extra item to detect whether there's a next page.
    results, total = await model_repo.search(
        query=q,
        format=format,
        license=license,
        limit=page_size + 1,
        cursor=cursor,
    )

    has_more = len(results) > page_size
    page_results = results[:page_size]

    next_cursor: str | None = None
    if has_more and page_results:
        last = page_results[-1]
        next_cursor = _encode_cursor(last.created_at.isoformat(), last.id)

    collection_url = f"{base}/search?q={q}"

    if accept_mode == "ap":
        if cursor is None:
            # First request: return collection envelope with first-page link.
            first_url = f"{collection_url}&page_size={page_size}" if has_more else None
            content = OrderedCollection(
                **{
                    "@context": AP_CONTEXT,
                    "id": collection_url,
                    "totalItems": total,
                    "first": first_url,
                }
            ).model_dump(by_alias=True)
        else:
            next_url = (
                f"{collection_url}&cursor={next_cursor}&page_size={page_size}"
                if next_cursor
                else None
            )
            content = OrderedCollectionPage(
                **{
                    "@context": AP_CONTEXT,
                    "id": f"{collection_url}&cursor={cursor}",
                    "partOf": collection_url,
                    "totalItems": total,
                    "first": None,
                    "orderedItems": [m.id for m in page_results],
                    "next": next_url,
                }
            ).model_dump(by_alias=True)
        media_type = "application/activity+json"
    else:
        instance_domain = cfg.instance_domain
        # Batch-fetch build/pin counts for this page of results.
        from sqlalchemy import func as _func
        from sqlalchemy import select as _select

        from built.infrastructure.db.models import BuildORM, ModelVersionORM, PinORM

        model_ids = [m.id for m in page_results]

        # latest version per model
        latest_ver_q = (
            _select(_func.max(ModelVersionORM.id).label("vid"), ModelVersionORM.model_id)
            .where(ModelVersionORM.model_id.in_(model_ids))
            .group_by(ModelVersionORM.model_id)
        ).subquery()

        build_count_q = await model_repo.session.execute(
            _select(BuildORM.model_version_id, _func.count().label("cnt"))
            .join(latest_ver_q, BuildORM.model_version_id == latest_ver_q.c.vid)
            .group_by(BuildORM.model_version_id)
        )
        build_counts = {row.model_version_id: row.cnt for row in build_count_q}

        pin_count_q = await model_repo.session.execute(
            _select(PinORM.model_version_id, _func.count().label("cnt"))
            .join(latest_ver_q, PinORM.model_version_id == latest_ver_q.c.vid)
            .group_by(PinORM.model_version_id)
        )
        pin_counts = {row.model_version_id: row.cnt for row in pin_count_q}

        # Map model_id → latest version id for lookup, and thumbnail_cid per version
        ver_for_model_q = await model_repo.session.execute(
            _select(latest_ver_q.c.model_id, latest_ver_q.c.vid)
        )
        ver_for_model = {row.model_id: row.vid for row in ver_for_model_q}

        # Fetch thumbnail_cid for the latest version of each model.
        thumb_q = await model_repo.session.execute(
            _select(ModelVersionORM.id, ModelVersionORM.thumbnail_cid).join(
                latest_ver_q, ModelVersionORM.id == latest_ver_q.c.vid
            )
        )
        ver_thumbnail_cid: dict[str, str | None] = {row.id: row.thumbnail_cid for row in thumb_q}

        items = [
            SearchResultItem(
                id=m.id,
                url=m.id,
                name=m.title,
                author=m.author_id.rstrip("/").rsplit("/", 1)[-1],
                version=1,
                format=_safe_format(m.format),
                license=m.license,
                thumbnail_url=(
                    f"{base}/ipfs/{ver_thumbnail_cid[ver_for_model[m.id]]}"
                    if ver_for_model.get(m.id) and ver_thumbnail_cid.get(ver_for_model[m.id])
                    else None
                ),
                build_count=build_counts.get(ver_for_model.get(m.id, ""), 0),
                pin_count=pin_counts.get(ver_for_model.get(m.id, ""), 0),
                published_at=m.created_at,
                instance=instance_domain,
                relevance_score=None,
            )
            for m in page_results
        ]
        content = SearchResponse(
            query=q,
            total=total,
            results=items,
            next_cursor=next_cursor,
        ).model_dump(by_alias=True, mode="json")
        media_type = "application/json"

    return JSONResponse(content=content, media_type=media_type)
