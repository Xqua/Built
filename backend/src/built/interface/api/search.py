import base64
from typing import Annotated

from fastapi import APIRouter, Query, Request
from fastapi.responses import JSONResponse

from built.interface.dependencies.actors import SettingsDep
from built.interface.dependencies.db import ActorRepoDep, CollectionRepoDep, ModelRepoDep
from built.interface.schemas.base import AP_CONTEXT, OrderedCollection, OrderedCollectionPage
from built.interface.schemas.models import ModelFormat
from built.interface.schemas.search import (
    ActorSearchItem,
    ActorSearchResponse,
    BuildSearchItem,
    BuildSearchResponse,
    CollectionSearchItem,
    CollectionSearchResponse,
    SearchResponse,
    SearchResultItem,
    SearchType,
    TagSearchItem,
    TagSearchResponse,
)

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
    summary="Search models, actors, builds, collections, or tags",
    description=(
        "Full-text + fuzzy search. Use ?type= to select entity kind: "
        "model (default), actor, build, collection, tag. "
        "Pagination is cursor-based via next_cursor."
    ),
    tags=["search"],
    responses={200: {"description": "Search results"}},
)
async def search(
    request: Request,
    model_repo: ModelRepoDep,
    actor_repo: ActorRepoDep,
    collection_repo: CollectionRepoDep,
    cfg: SettingsDep,
    q: Annotated[
        str | None,
        Query(description="Full-text search query. Omit to browse recent items."),
    ] = None,
    type: Annotated[
        SearchType,
        Query(description="Entity kind: model, actor, build, collection, tag."),
    ] = "model",
    format: Annotated[
        list[str],
        Query(description="(model) Filter by file format. Repeatable: ?format=FCStd&format=OpenSCAD."),
    ] = [],
    license: Annotated[
        list[str],
        Query(description="(model) Filter by SPDX license identifier. Repeatable."),
    ] = [],
    instance: Annotated[
        str | None,
        Query(description="Pass 'local' to restrict to this instance only."),
    ] = None,
    cursor: Annotated[
        str | None,
        Query(description="Opaque pagination cursor from a previous response."),
    ] = None,
    page_size: Annotated[
        int,
        Query(description="Items per page. Default 20, maximum 100.", ge=1, le=100),
    ] = 20,
    has_builds: Annotated[
        bool,
        Query(description="(model) Only return models with at least one build."),
    ] = False,
    has_remixes: Annotated[
        bool,
        Query(description="(model) Only return models with at least one remix."),
    ] = False,
    parametric: Annotated[
        bool,
        Query(description="(model) Only return parametric models."),
    ] = False,
) -> JSONResponse:
    base = cfg.base_url
    accept_mode: str = request.state.accept_mode

    # ── actors ────────────────────────────────────────────────────────────────
    if type == "actor":
        actors, total = await actor_repo.search(
            query=q, limit=page_size + 1, cursor=cursor
        )
        has_more = len(actors) > page_size
        page_actors = actors[:page_size]
        next_cursor: str | None = None
        if has_more and page_actors:
            last_a = page_actors[-1]
            next_cursor = _encode_cursor(last_a.created_at.isoformat(), last_a.id)
        items_a = [
            ActorSearchItem(
                id=a.id,
                url=a.id,
                username=a.username,
                display_name=a.display_name,
                avatar_url=(
                    f"{base}/ipfs/{a.avatar_url}"
                    if a.avatar_url and not a.avatar_url.startswith("http")
                    else a.avatar_url
                ),
                bio=a.bio,
            )
            for a in page_actors
        ]
        content: dict[str, object] = ActorSearchResponse(
            query=q, total=total, results=items_a, next_cursor=next_cursor
        ).model_dump(by_alias=True, mode="json")
        return JSONResponse(content=content, media_type="application/json")

    # ── builds ────────────────────────────────────────────────────────────────
    if type == "build":
        rows_b, total_b = await model_repo.search_builds(
            query=q, limit=page_size + 1, cursor=cursor
        )
        has_more_b = len(rows_b) > page_size
        page_rows_b = rows_b[:page_size]
        next_cursor_b: str | None = None
        if has_more_b and page_rows_b:
            last_build = page_rows_b[-1][0]
            next_cursor_b = _encode_cursor(last_build.created_at.isoformat(), last_build.id)
        items_b = [
            BuildSearchItem(
                id=build.id,
                url=build.id,
                builder_username=actor.username,
                builder_display_name=actor.display_name,
                builder_avatar_url=(
                    f"{base}/ipfs/{actor.avatar_url}"
                    if actor.avatar_url and not actor.avatar_url.startswith("http")
                    else actor.avatar_url
                ),
                model_title=model.title,
                model_url=model.id,
                notes=build.notes,
                material=build.material,
                machine=build.machine,
                photo_url=f"{base}/ipfs/{build.photo_cid}" if build.photo_cid else None,
                created_at=build.created_at,
            )
            for build, actor, model in page_rows_b
        ]
        content_b: dict[str, object] = BuildSearchResponse(
            query=q, total=total_b, results=items_b, next_cursor=next_cursor_b
        ).model_dump(by_alias=True, mode="json")
        return JSONResponse(content=content_b, media_type="application/json")

    # ── collections ───────────────────────────────────────────────────────────
    if type == "collection":
        rows_c, total_c = await collection_repo.search(
            query=q, limit=page_size + 1, cursor=cursor
        )
        has_more_c = len(rows_c) > page_size
        page_rows_c = rows_c[:page_size]
        next_cursor_c: str | None = None
        if has_more_c and page_rows_c:
            last_coll = page_rows_c[-1][0]
            next_cursor_c = _encode_cursor(last_coll.created_at.isoformat(), last_coll.id)
        items_c = [
            CollectionSearchItem(
                id=coll.id,
                url=coll.id,
                name=coll.name,
                description=coll.description,
                owner_username=owner.username,
                model_count=model_count,
                created_at=coll.created_at,
            )
            for coll, owner, model_count in page_rows_c
        ]
        content_c: dict[str, object] = CollectionSearchResponse(
            query=q, total=total_c, results=items_c, next_cursor=next_cursor_c
        ).model_dump(by_alias=True, mode="json")
        return JSONResponse(content=content_c, media_type="application/json")

    # ── tags ──────────────────────────────────────────────────────────────────
    if type == "tag":
        tag_rows, total_t = await model_repo.search_tags(query=q, limit=page_size)
        items_t = [TagSearchItem(name=name, model_count=cnt) for name, cnt in tag_rows]
        content_t: dict[str, object] = TagSearchResponse(
            query=q, total=total_t, results=items_t
        ).model_dump(by_alias=True, mode="json")
        return JSONResponse(content=content_t, media_type="application/json")

    # ── models (default) ──────────────────────────────────────────────────────
    results, total_m = await model_repo.search(
        query=q,
        format=format or None,
        license=license or None,
        limit=page_size + 1,
        cursor=cursor,
        has_builds=has_builds,
        has_remixes=has_remixes,
        parametric=parametric,
    )

    has_more_m = len(results) > page_size
    page_results = results[:page_size]

    next_cursor_m: str | None = None
    if has_more_m and page_results:
        last_m = page_results[-1]
        next_cursor_m = _encode_cursor(last_m.created_at.isoformat(), last_m.id)

    collection_url = f"{base}/search?q={q}"

    if accept_mode == "ap":
        if cursor is None:
            first_url = f"{collection_url}&page_size={page_size}" if has_more_m else None
            content_ap: dict[str, object] = OrderedCollection(
                **{
                    "@context": AP_CONTEXT,
                    "id": collection_url,
                    "totalItems": total_m,
                    "first": first_url,
                }
            ).model_dump(by_alias=True)
        else:
            next_url = (
                f"{collection_url}&cursor={next_cursor_m}&page_size={page_size}"
                if next_cursor_m
                else None
            )
            content_ap = OrderedCollectionPage(
                **{
                    "@context": AP_CONTEXT,
                    "id": f"{collection_url}&cursor={cursor}",
                    "partOf": collection_url,
                    "totalItems": total_m,
                    "first": None,
                    "orderedItems": [m.id for m in page_results],
                    "next": next_url,
                }
            ).model_dump(by_alias=True)
        return JSONResponse(content=content_ap, media_type="application/activity+json")

    instance_domain = cfg.instance_domain
    model_ids = [m.id for m in page_results]
    ver_for_model = await model_repo.get_latest_version_ids_batch(model_ids)
    ver_thumbnail_cid = await model_repo.get_thumbnail_cids_batch(list(ver_for_model.values()))
    counts = await model_repo.get_counts_batch(model_ids)

    items_m = [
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
            build_count=counts.get(m.id, {}).get("build_count", 0),
            pin_count=counts.get(m.id, {}).get("pin_count", 0),
            published_at=m.created_at,
            instance=instance_domain,
            relevance_score=None,
        )
        for m in page_results
    ]
    content_rest: dict[str, object] = SearchResponse(
        query=q,
        total=total_m,
        results=items_m,
        next_cursor=next_cursor_m,
    ).model_dump(by_alias=True, mode="json")
    return JSONResponse(content=content_rest, media_type="application/json")
