"""TwoInstanceClient — routes httpx requests to the correct ASGI app by domain.

The InboxProcessor calls ``fetch_public_key``, which makes an HTTP GET to the
sender's actor URL.  In the federation smoke tests that URL will be on the
*other* instance (e.g. A fetches B's actor while processing an inbox POST from
B).  By injecting this client as the shared ``http_client`` on both apps'
``app.state``, cross-instance key fetches are resolved through the in-process
ASGI transport instead of real TCP sockets.

This is intentionally minimal: only GET and POST are needed for the smoke test
scenarios.  aclose() tears down both underlying clients.
"""

from __future__ import annotations

import httpx
from httpx import ASGITransport


class TwoInstanceClient:
    """An httpx-compatible client that routes requests to instance A or B based on URL.

    Usage:
        client = TwoInstanceClient(app_a, app_b, "a.built.local", "b.built.local")
        resp = await client.get("http://a.built.local/users/alice")   # → app_a
        resp = await client.post("http://b.built.local/users/bob/inbox", ...)  # → app_b
    """

    def __init__(
        self,
        app_a: object,
        app_b: object,
        domain_a: str,
        domain_b: str,
    ) -> None:
        self._client_a = httpx.AsyncClient(
            transport=ASGITransport(app=app_a),  # type: ignore[arg-type]
            base_url=f"http://{domain_a}",
        )
        self._client_b = httpx.AsyncClient(
            transport=ASGITransport(app=app_b),  # type: ignore[arg-type]
            base_url=f"http://{domain_b}",
        )
        self._domain_a = domain_a
        self._domain_b = domain_b

    def _pick(self, url: str) -> httpx.AsyncClient:
        """Return the client whose base URL matches the given URL."""
        if self._domain_a in url:
            return self._client_a
        if self._domain_b in url:
            return self._client_b
        # Fall back to client A for unknown domains (test utility — not production code).
        return self._client_a

    async def get(self, url: str, **kwargs: object) -> httpx.Response:
        return await self._pick(url).get(url, **kwargs)

    async def post(self, url: str, **kwargs: object) -> httpx.Response:
        return await self._pick(url).post(url, **kwargs)

    async def aclose(self) -> None:
        await self._client_a.aclose()
        await self._client_b.aclose()

    # Context-manager support so callers can use ``async with TwoInstanceClient(...) as c:``
    async def __aenter__(self) -> "TwoInstanceClient":
        return self

    async def __aexit__(self, *_: object) -> None:
        await self.aclose()
