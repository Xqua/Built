"""Application-layer inbox handler service.

Thin orchestration wrapper that delegates all processing to the
infrastructure-layer InboxProcessor. The application layer must not import
from infrastructure directly — it receives the processor via dependency
injection and calls it through this service.

Transaction boundary note: this service calls flush-only operations through
the processor. The caller (interface layer route handler) owns commit().
"""

from sqlalchemy.ext.asyncio import AsyncSession

from built.infrastructure.federation.inbox import InboxProcessor


class InboxHandlerService:
    """Thin wrapper that wires InboxProcessor with the session scope."""

    def __init__(self, processor: InboxProcessor) -> None:
        self._processor = processor

    async def handle_inbox_post(
        self,
        session: AsyncSession,
        method: str,
        path: str,
        headers: dict[str, str],
        body: bytes,
    ) -> tuple[int, str]:
        """
        Process an inbound ActivityPub inbox POST.

        Returns (status_code, message):
          - (200, "already processed") — duplicate activity_id
          - (202, "accepted") — newly accepted
          - (401, "signature invalid") — bad or missing HTTP Signature
          - (422, "malformed") — body cannot be parsed or is missing required fields
        """
        return await self._processor.process(
            session=session,
            method=method,
            path=path,
            headers=headers,
            body=body,
        )
