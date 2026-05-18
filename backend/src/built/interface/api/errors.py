from collections.abc import Sequence
from typing import Any

from fastapi import HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from loguru import logger

_PROBLEM_BASE = "https://built.xqua.org/problems"

# Map HTTPException status codes to stable (slug, title) pairs.
_HTTP_STATUS_MAP: dict[int, tuple[str, str]] = {
    400: ("validation-error", "Bad Request"),
    401: ("signature-verification-failed", "Unauthorized"),
    403: ("forbidden", "Forbidden"),
    404: ("not-found", "Not Found"),
    405: ("method-not-allowed", "Method Not Allowed"),
    406: ("not-acceptable", "Not Acceptable"),
    409: ("slug-conflict", "Conflict"),
    410: ("gone", "Gone"),
    415: ("unsupported-media-type", "Unsupported Media Type"),
    422: ("validation-error", "Unprocessable Entity"),
    429: ("rate-limited", "Too Many Requests"),
    500: ("internal-error", "Internal Server Error"),
}


def problem_response(
    *,
    type_slug: str,
    title: str,
    status: int,
    detail: str,
    instance: str,
) -> JSONResponse:
    """Construct a RFC 7807 Problem Details JSON response."""
    body = {
        "type": f"{_PROBLEM_BASE}/{type_slug}",
        "title": title,
        "status": status,
        "detail": detail,
        "instance": instance,
    }
    return JSONResponse(
        content=body,
        status_code=status,
        media_type="application/problem+json",
    )


def _format_validation_errors(errors: Sequence[Any]) -> str:
    """Flatten Pydantic v2 validation error list into a single readable string."""
    parts: list[str] = []
    for err in errors:
        loc = " → ".join(str(s) for s in err.get("loc", []))
        msg = err.get("msg", "invalid value")
        parts.append(f"{loc}: {msg}" if loc else msg)
    return "; ".join(parts)


async def validation_exception_handler(
    request: Request,
    exc: RequestValidationError,
) -> JSONResponse:
    detail = _format_validation_errors(exc.errors())
    logger.debug(
        "Request validation failed",
        path=request.url.path,
        detail=detail,
    )
    return problem_response(
        type_slug="validation-error",
        title="Validation Error",
        status=422,
        detail=detail,
        instance=str(request.url.path),
    )


async def http_exception_handler(
    request: Request,
    exc: HTTPException,
) -> JSONResponse:
    status = exc.status_code
    slug, title = _HTTP_STATUS_MAP.get(status, ("internal-error", "Error"))
    detail = str(exc.detail) if exc.detail else title
    logger.debug(
        "HTTP exception",
        path=request.url.path,
        status=status,
        detail=detail,
    )
    return problem_response(
        type_slug=slug,
        title=title,
        status=status,
        detail=detail,
        instance=str(request.url.path),
    )


async def generic_exception_handler(
    request: Request,
    exc: Exception,
) -> JSONResponse:
    # Log full traceback server-side; never expose internals to the client.
    logger.exception(
        "Unhandled exception",
        path=request.url.path,
        method=request.method,
    )
    return problem_response(
        type_slug="internal-error",
        title="Internal Server Error",
        status=500,
        detail="An unexpected error occurred. Please try again later.",
        instance=str(request.url.path),
    )
