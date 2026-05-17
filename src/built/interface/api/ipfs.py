from fastapi import APIRouter
from fastapi.responses import RedirectResponse

from built.interface.dependencies.config import settings

router = APIRouter(prefix="/ipfs", tags=["storage"])


def _gateway_url() -> str:
    return settings.kubo_gateway_url


@router.get(
    "/{cid}",
    response_model=None,
    status_code=302,
    summary="IPFS content gateway",
    description=(
        "Proxy request to the local kubo IPFS gateway for the given CID. "
        "In this stub, returns a 302 redirect to the kubo gateway URL rather than "
        "proxying the content inline. The redirect target is "
        "{kubo_gateway_url}/ipfs/{cid}. "
        "This endpoint is rate-limited per IP in production. "
        "CID must be a valid base32 or base58 IPFS content identifier."
    ),
    tags=["storage"],
    responses={
        302: {
            "description": "Redirect to kubo gateway",
            "headers": {
                "Location": {
                    "description": "Kubo gateway URL for this CID",
                    "schema": {"type": "string"},
                }
            },
        },
        404: {
            "description": "CID not found on this gateway",
            "content": {"application/problem+json": {}},
        },
    },
)
async def get_ipfs_content(cid: str) -> RedirectResponse:
    target = f"{_gateway_url()}/ipfs/{cid}"
    return RedirectResponse(url=target, status_code=302)
