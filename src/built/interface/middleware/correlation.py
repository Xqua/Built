import uuid

from loguru import logger
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import Response
from starlette.types import ASGIApp

_CORRELATION_ID_HEADER = "X-Correlation-ID"


class CorrelationMiddleware(BaseHTTPMiddleware):
    """Generate a UUID correlation ID per request and bind it to the Loguru
    context for the duration of the request.

    The ID is also echoed back to the caller in the X-Correlation-ID response
    header so that client-side error reports can be correlated with server logs.
    """

    def __init__(self, app: ASGIApp) -> None:
        super().__init__(app)

    async def dispatch(
        self,
        request: Request,
        call_next: RequestResponseEndpoint,
    ) -> Response:
        # Prefer a client-supplied ID so distributed traces remain correlated,
        # but never trust it blindly — validate that it looks like a UUID.
        raw = request.headers.get(_CORRELATION_ID_HEADER)
        try:
            correlation_id = str(uuid.UUID(raw)) if raw else str(uuid.uuid4())
        except ValueError:
            correlation_id = str(uuid.uuid4())

        with logger.contextualize(correlation_id=correlation_id):
            response = await call_next(request)

        response.headers[_CORRELATION_ID_HEADER] = correlation_id
        return response
