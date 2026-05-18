import httpx
from fastapi import APIRouter, HTTPException
from fastapi.responses import Response

from built.interface.dependencies.actors import HttpClientDep
from built.interface.dependencies.config import settings

router = APIRouter(prefix="/ipfs", tags=["storage"])


@router.get(
    "/{cid}",
    response_model=None,
    status_code=200,
    summary="IPFS content gateway",
    description=(
        "Proxy content from the local kubo IPFS gateway for the given CID. "
        "Streams the file bytes through the backend so browsers can fetch IPFS "
        "content without direct access to the kubo container."
    ),
    tags=["storage"],
    responses={
        200: {"description": "File content"},
        404: {"description": "CID not found", "content": {"application/problem+json": {}}},
    },
)
async def get_ipfs_content(cid: str, http_client: HttpClientDep) -> Response:
    target = f"{settings.kubo_gateway_url}/ipfs/{cid}"
    try:
        resp = await http_client.get(target, follow_redirects=True, timeout=30.0)
    except httpx.RequestError as exc:
        raise HTTPException(status_code=502, detail=f"IPFS gateway unreachable: {exc}") from exc

    if resp.status_code == 404:
        raise HTTPException(status_code=404, detail=f"CID {cid} not found on this gateway")
    if resp.status_code >= 400:
        raise HTTPException(status_code=502, detail=f"IPFS gateway error: {resp.status_code}")

    content_type = resp.headers.get("content-type", "application/octet-stream")
    return Response(
        content=resp.content,
        media_type=content_type,
        headers={
            "Cache-Control": "public, max-age=31536000, immutable",
            "Access-Control-Allow-Origin": "*",
        },
    )
