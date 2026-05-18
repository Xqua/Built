"""Well-known discovery endpoints — WebFinger, NodeInfo, host-meta."""

from typing import Annotated

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import JSONResponse, Response
from sqlalchemy import func, select

from built.infrastructure.db.models import ActorORM, ModelORM
from built.interface.dependencies.actors import WebFingerServiceDep
from built.interface.dependencies.config import settings
from built.interface.dependencies.db import DatabaseDep
from built.interface.schemas.nodeinfo import NodeInfoResponse, NodeInfoSoftware, NodeInfoUsage

# /.well-known/* endpoints are exempt from content negotiation middleware.
# They return their canonical formats unconditionally (JRD+JSON, JSON, XML).
router = APIRouter(prefix="/.well-known", tags=["federation"])

# /nodeinfo/2.1 lives outside /.well-known/ so it uses a separate prefix.
nodeinfo_router = APIRouter(prefix="/nodeinfo", tags=["federation"])


def _base_url() -> str:
    return settings.base_url


def _domain() -> str:
    return settings.instance_domain


@router.get(
    "/webfinger",
    response_model=None,
    status_code=200,
    summary="WebFinger lookup",
    description=(
        "WebFinger (RFC 7033) discovery endpoint. "
        "Required query parameter: resource=acct:{username}@{domain}. "
        "Returns a JRD document with a self link pointing to the AP actor document. "
        "This endpoint is exempt from AP content negotiation — it always returns "
        "application/jrd+json regardless of the Accept header."
    ),
    tags=["federation"],
    responses={
        200: {
            "description": "JRD document",
            "content": {"application/jrd+json": {}},
        },
        400: {
            "description": "Missing or malformed resource parameter",
            "content": {"application/problem+json": {}},
        },
        404: {
            "description": "Resource not found on this instance",
            "content": {"application/problem+json": {}},
        },
    },
)
async def webfinger(
    resource: Annotated[
        str,
        Query(description="acct: URI of the resource to look up, e.g. acct:leo@built.xqua.org"),
    ],
    wf_svc: WebFingerServiceDep,
) -> Response:
    try:
        body = await wf_svc.resolve(resource)
    except ValueError as exc:
        msg = str(exc)
        if "not found" in msg or "not served" in msg:
            raise HTTPException(status_code=404, detail=msg) from exc
        raise HTTPException(status_code=400, detail=msg) from exc

    return Response(
        content=body.model_dump_json(by_alias=True),
        status_code=200,
        media_type="application/jrd+json",
    )


@router.get(
    "/nodeinfo",
    response_model=None,
    status_code=200,
    summary="NodeInfo discovery document",
    description=(
        "Returns the NodeInfo discovery document — a JSON object with a links array "
        "pointing to the NodeInfo 2.1 endpoint at /nodeinfo/2.1. "
        "This is the standard two-step NodeInfo lookup: clients fetch this URL first "
        "to discover the full NodeInfo endpoint."
    ),
    tags=["federation"],
    responses={
        200: {
            "description": "NodeInfo links discovery document",
            "content": {"application/json": {}},
        },
    },
)
async def nodeinfo_discovery() -> JSONResponse:
    base = _base_url()
    content = {
        "links": [
            {
                "rel": "http://nodeinfo.diaspora.software/ns/schema/2.1",
                "href": f"{base}/nodeinfo/2.1",
            }
        ]
    }
    return JSONResponse(content=content, media_type="application/json")


@router.get(
    "/host-meta",
    response_model=None,
    status_code=200,
    summary="Host-meta XRD document",
    description=(
        "Returns an XRD document with the WebFinger link template. "
        "Required for Mastodon bridge compatibility — Mastodon fetches /.well-known/host-meta "
        "to discover the WebFinger endpoint template before performing WebFinger lookups."
    ),
    tags=["federation"],
    responses={
        200: {
            "description": "XRD document",
            "content": {"application/xrd+xml": {}},
        },
    },
)
async def host_meta() -> Response:
    base = _base_url()
    xml_body = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<XRD xmlns="http://docs.oasis-open.org/ns/xri/xrd-1.0">\n'
        f'  <Link rel="lrdd" template="{base}/.well-known/webfinger?resource={{uri}}"/>\n'
        "</XRD>"
    )
    return Response(
        content=xml_body,
        status_code=200,
        media_type="application/xrd+xml",
    )


@nodeinfo_router.get(
    "/2.1",
    response_model=NodeInfoResponse,
    status_code=200,
    summary="NodeInfo 2.1",
    description=(
        "Returns the full NodeInfo 2.1 document describing this instance. "
        "Includes software name/version, supported protocols, usage statistics, "
        "and registration status."
    ),
    tags=["federation"],
    responses={
        200: {
            "description": "NodeInfo 2.1 document",
            "content": {"application/json": {}},
        },
    },
)
async def nodeinfo_21(db: DatabaseDep) -> NodeInfoResponse:
    actor_count_result = await db.execute(
        select(func.count()).select_from(ActorORM).where(ActorORM.is_local.is_(True))
    )
    actor_count: int = actor_count_result.scalar_one()

    post_count_result = await db.execute(select(func.count()).select_from(ModelORM))
    post_count: int = post_count_result.scalar_one()

    return NodeInfoResponse(
        version="2.1",
        software=NodeInfoSoftware(name="built", version="0.1.0"),
        protocols=["activitypub"],
        usage=NodeInfoUsage(
            users={"total": actor_count, "activeMonth": actor_count, "activeHalfyear": actor_count},
            localPosts=post_count,
        ),
        openRegistrations=True,
    )
