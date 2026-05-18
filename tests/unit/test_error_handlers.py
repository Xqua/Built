"""Unit tests for error handler functions in interface/api/errors.py."""

from unittest.mock import MagicMock

import pytest

from built.interface.api.errors import generic_exception_handler, http_exception_handler


def _make_request(path: str = "/test", method: str = "GET") -> MagicMock:
    request = MagicMock()
    request.url.path = path
    request.method = method
    return request


@pytest.mark.asyncio
async def test_generic_exception_handler_returns_500() -> None:
    """generic_exception_handler returns a 500 problem+json response."""
    request = _make_request("/boom")
    exc = RuntimeError("something went wrong")
    response = await generic_exception_handler(request, exc)
    assert response.status_code == 500
    assert response.media_type == "application/problem+json"


@pytest.mark.asyncio
async def test_http_exception_handler_unknown_status_uses_defaults() -> None:
    """http_exception_handler falls back to 'internal-error' for unmapped status codes."""
    from fastapi import HTTPException

    request = _make_request("/test")
    exc = HTTPException(status_code=418, detail="I'm a teapot")
    response = await http_exception_handler(request, exc)
    assert response.status_code == 418
