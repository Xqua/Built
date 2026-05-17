import httpx
from loguru import logger


class KuboClient:
    """HTTP client for the kubo IPFS node API. Talks to /api/v0/* endpoints."""

    def __init__(self, api_url: str, gateway_url: str, http_client: httpx.AsyncClient) -> None:
        self._api_url = api_url.rstrip("/")
        self.gateway_url = gateway_url.rstrip("/")
        self._http = http_client

    async def add(self, content: bytes, filename: str) -> str:
        """Upload content to IPFS. Returns the CID."""
        response = await self._http.post(
            f"{self._api_url}/api/v0/add",
            files={"file": (filename, content, "application/octet-stream")},
        )
        response.raise_for_status()
        data = response.json()
        cid: str = data["Hash"]
        logger.info("IPFS add complete", cid=cid, filename=filename, size=data.get("Size"))
        return cid

    async def pin_add(self, cid: str) -> None:
        """Pin a CID on this node. Blocks until pinned."""
        response = await self._http.post(
            f"{self._api_url}/api/v0/pin/add",
            params={"arg": cid},
        )
        response.raise_for_status()
        logger.info("IPFS pin added", cid=cid)

    async def pin_rm(self, cid: str) -> None:
        """Unpin a CID. Silent if not pinned."""
        response = await self._http.post(
            f"{self._api_url}/api/v0/pin/rm",
            params={"arg": cid},
        )
        # 500 with "not pinned" body is the kubo API's way of saying "already unpinned".
        if response.status_code == 500 and b"not pinned" in response.content:
            logger.debug("IPFS pin_rm: CID was not pinned", cid=cid)
            return
        response.raise_for_status()
        logger.info("IPFS pin removed", cid=cid)

    async def pin_ls(self, cid: str) -> bool:
        """Check if a CID is pinned on this node."""
        response = await self._http.post(
            f"{self._api_url}/api/v0/pin/ls",
            params={"arg": cid},
        )
        if response.status_code == 500:
            # kubo returns 500 when the CID is not pinned.
            return False
        response.raise_for_status()
        data = response.json()
        return cid in data.get("Keys", {})

    async def cat(self, cid: str) -> bytes:
        """Fetch content by CID. Used for verification."""
        response = await self._http.post(
            f"{self._api_url}/api/v0/cat",
            params={"arg": cid},
        )
        response.raise_for_status()
        return response.content

    def gateway_url_for(self, cid: str) -> str:
        """Returns the HTTPS gateway URL for a CID."""
        return f"{self.gateway_url}/ipfs/{cid}"

    def ipfs_uri(self, cid: str) -> str:
        """Returns the ipfs:// URI."""
        return f"ipfs://{cid}"
