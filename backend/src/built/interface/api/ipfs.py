import httpx
from fastapi import APIRouter, HTTPException, UploadFile
from fastapi.responses import JSONResponse, Response
from pydantic import BaseModel

from built.interface.dependencies.actors import HttpClientDep
from built.interface.dependencies.auth import CurrentActorDep
from built.interface.dependencies.config import settings
from built.interface.dependencies.models import KuboClientDep

router = APIRouter(prefix="/ipfs", tags=["storage"])


class UploadResponse(BaseModel):
    cid: str
    url: str


@router.post(
    "/add",
    response_model=UploadResponse,
    status_code=201,
    summary="Upload a file to IPFS",
    description="Upload any file (photo, attachment) to the local kubo node. Returns the CID and public gateway URL. Requires authentication.",
    responses={
        401: {"description": "Session token absent or invalid"},
        413: {"description": "File too large"},
    },
)
async def upload_to_ipfs(
    file: UploadFile,
    kubo: KuboClientDep,
    _current_actor: CurrentActorDep,  # auth guard only
) -> JSONResponse:
    MAX_BYTES = 20 * 1024 * 1024  # 20 MB
    data = await file.read()
    if len(data) > MAX_BYTES:
        raise HTTPException(status_code=413, detail="File exceeds 20 MB limit")

    cid = await kubo.add(data, file.filename or "upload")
    await kubo.pin_add(cid)
    url = kubo.gateway_url_for(cid)
    return JSONResponse(
        content={"cid": cid, "url": url},
        status_code=201,
    )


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
