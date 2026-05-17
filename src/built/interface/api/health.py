from fastapi import APIRouter
from fastapi.responses import JSONResponse

router = APIRouter(tags=["health"])


@router.get(
    "/health", response_model=None, status_code=200, summary="Liveness probe", tags=["health"]
)
async def health_check() -> JSONResponse:
    """Liveness probe. Always returns JSON regardless of the Accept header.

    The content-negotiation middleware exempts /health from negotiation so this
    endpoint is always reachable by infrastructure probes that send no Accept.
    """
    return JSONResponse(
        content={"status": "ok", "version": "0.1.0"},
        media_type="application/json",
    )
