import json

from loguru import logger
from starlette.middleware.base import BaseHTTPMiddleware, RequestResponseEndpoint
from starlette.requests import Request
from starlette.responses import Response
from starlette.types import ASGIApp

# Paths that bypass content negotiation and always return their native type.
_NEGOTIATION_EXEMPT_PREFIXES: tuple[str, ...] = (
    "/.well-known/",
    "/openapi.json",
    "/docs",
    "/health",
)

_PROBLEM_TYPE_NOT_ACCEPTABLE = "https://built.xqua.org/problems/not-acceptable"
_SUPPORTED_TYPES_DETAIL = "Supported types: application/activity+json, application/json"


def _parse_accept_mode(accept_header: str | None) -> str:
    """Resolve an Accept header string to one of 'ap', 'json', 'html', 'none'.

    Parses quality values (q=) per RFC 7231 §5.3.2 and selects the highest-
    priority media range that the server can satisfy. Ties are broken by
    server preference: ap > json > html.
    """
    if not accept_header:
        # Absent header treated as */* → json (safe default for curl / health probes).
        return "json"

    # Parse each media-range into (type/subtype, params dict, q value).
    candidates: list[tuple[str, dict[str, str], float]] = []
    for part in accept_header.split(","):
        part = part.strip()
        if not part:
            continue
        segments = [s.strip() for s in part.split(";")]
        media_range = segments[0].lower()
        params: dict[str, str] = {}
        q = 1.0
        for seg in segments[1:]:
            if "=" in seg:
                k, _, v = seg.partition("=")
                k = k.strip().lower()
                v = v.strip().strip('"')
                if k == "q":
                    try:
                        q = float(v)
                    except ValueError:
                        q = 1.0
                else:
                    params[k] = v
        candidates.append((media_range, params, q))

    if not candidates:
        return "json"

    # Sort by q descending; stable sort preserves the original header order for ties.
    candidates.sort(key=lambda c: c[2], reverse=True)

    for media_range, params, _ in candidates:
        if media_range == "application/activity+json":
            return "ap"
        if media_range == "application/ld+json":
            profile = params.get("profile", "")
            if profile == "https://www.w3.org/ns/activitystreams":
                return "ap"
        if media_range == "application/json":
            return "json"
        if media_range == "text/html":
            return "html"
        if media_range in ("*/*", "application/*"):
            # Wildcard — resolve to the server default (json).
            return "json"

    return "none"


def _not_acceptable_response(path: str) -> Response:
    body = json.dumps(
        {
            "type": _PROBLEM_TYPE_NOT_ACCEPTABLE,
            "title": "Not Acceptable",
            "status": 406,
            "detail": _SUPPORTED_TYPES_DETAIL,
            "instance": path,
        }
    )
    return Response(
        content=body,
        status_code=406,
        media_type="application/problem+json",
    )


class ContentNegotiationMiddleware(BaseHTTPMiddleware):
    """Resolve the Accept header to an accept_mode and short-circuit with 406
    for unsatisfiable or unsupported media types.

    Sets request.state.accept_mode to one of 'ap' or 'json' before the route
    handler runs. Routes that serve both representations use this value via the
    get_accept_mode dependency.
    """

    def __init__(self, app: ASGIApp) -> None:
        super().__init__(app)

    async def dispatch(
        self,
        request: Request,
        call_next: RequestResponseEndpoint,
    ) -> Response:
        path = request.url.path

        if any(path.startswith(prefix) for prefix in _NEGOTIATION_EXEMPT_PREFIXES):
            return await call_next(request)

        accept_header = request.headers.get("accept")
        mode = _parse_accept_mode(accept_header)

        logger.debug(
            "Content negotiation resolved",
            accept_header=accept_header,
            accept_mode=mode,
            path=path,
        )

        if mode in ("html", "none"):
            return _not_acceptable_response(path)

        request.state.accept_mode = mode
        return await call_next(request)
