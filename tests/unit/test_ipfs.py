"""Unit tests for KuboClient and IPFS-related interactions.

All network I/O is mocked via httpx.AsyncClient mocks.
"""

from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
import pytest

from built.infrastructure.ipfs.client import KuboClient


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _make_response(
    *,
    status_code: int = 200,
    json_data: dict[str, Any] | None = None,
    content: bytes = b"",
) -> MagicMock:
    resp = MagicMock(spec=httpx.Response)
    resp.status_code = status_code
    resp.content = content
    if json_data is not None:
        resp.json = MagicMock(return_value=json_data)
    resp.raise_for_status = MagicMock()
    if status_code >= 400:
        resp.raise_for_status.side_effect = httpx.HTTPStatusError(
            "error", request=MagicMock(), response=resp
        )
    return resp


def _make_client(
    api_url: str = "http://localhost:5001",
    gateway_url: str = "http://localhost:8080",
) -> tuple[KuboClient, MagicMock]:
    http = MagicMock()
    http.post = AsyncMock()
    client = KuboClient(api_url=api_url, gateway_url=gateway_url, http_client=http)
    return client, http


# ---------------------------------------------------------------------------
# add()
# ---------------------------------------------------------------------------


class TestKuboAdd:
    @pytest.mark.asyncio
    async def test_add_returns_cid(self) -> None:
        """add() returns the CID from the kubo /api/v0/add response."""
        client, http = _make_client()
        http.post.return_value = _make_response(
            json_data={"Hash": "QmTest123", "Size": "42"}
        )

        cid = await client.add(b"model data", "model.FCStd")

        assert cid == "QmTest123"

    @pytest.mark.asyncio
    async def test_add_calls_correct_endpoint(self) -> None:
        """add() posts to /api/v0/add."""
        client, http = _make_client()
        http.post.return_value = _make_response(json_data={"Hash": "QmABC", "Size": "10"})

        await client.add(b"bytes", "file.FCStd")

        call_url: str = http.post.call_args.args[0]
        assert call_url.endswith("/api/v0/add")

    @pytest.mark.asyncio
    async def test_add_raises_on_http_error(self) -> None:
        """add() propagates HTTP errors from the kubo API."""
        client, http = _make_client()
        http.post.return_value = _make_response(status_code=500)

        with pytest.raises(httpx.HTTPStatusError):
            await client.add(b"bytes", "file.FCStd")


# ---------------------------------------------------------------------------
# pin_add()
# ---------------------------------------------------------------------------


class TestKuboPinAdd:
    @pytest.mark.asyncio
    async def test_pin_add_calls_correct_endpoint(self) -> None:
        """pin_add() posts to /api/v0/pin/add with the CID as the 'arg' param."""
        client, http = _make_client()
        http.post.return_value = _make_response(json_data={"Pins": ["QmPINNED"]})

        await client.pin_add("QmPINNED")

        call_url: str = http.post.call_args.args[0]
        assert call_url.endswith("/api/v0/pin/add")
        params: dict[str, str] = http.post.call_args.kwargs["params"]
        assert params["arg"] == "QmPINNED"


# ---------------------------------------------------------------------------
# pin_ls()
# ---------------------------------------------------------------------------


class TestKuboPinLs:
    @pytest.mark.asyncio
    async def test_pin_ls_returns_false_on_500(self) -> None:
        """pin_ls() returns False when kubo responds with 500 (CID not pinned)."""
        client, http = _make_client()
        resp = MagicMock()
        resp.status_code = 500
        resp.raise_for_status = MagicMock()
        http.post.return_value = resp

        result = await client.pin_ls("QmNOTPINNED")

        assert result is False

    @pytest.mark.asyncio
    async def test_pin_ls_returns_true_when_pinned(self) -> None:
        """pin_ls() returns True when the CID is present in the Keys dict."""
        cid = "QmPINNED"
        client, http = _make_client()
        http.post.return_value = _make_response(
            json_data={"Keys": {cid: {"Type": "recursive"}}}
        )

        result = await client.pin_ls(cid)

        assert result is True

    @pytest.mark.asyncio
    async def test_pin_ls_returns_false_when_cid_not_in_keys(self) -> None:
        """pin_ls() returns False when the response has Keys but CID is absent."""
        client, http = _make_client()
        http.post.return_value = _make_response(json_data={"Keys": {}})

        result = await client.pin_ls("QmMISSING")

        assert result is False


# ---------------------------------------------------------------------------
# gateway_url_for() and ipfs_uri()
# ---------------------------------------------------------------------------


class TestKuboUrlHelpers:
    def test_gateway_url_for_cid(self) -> None:
        """gateway_url_for() returns an HTTPS gateway URL for the given CID."""
        client, _ = _make_client(gateway_url="https://gateway.example.com")

        url = client.gateway_url_for("QmTEST")

        assert url == "https://gateway.example.com/ipfs/QmTEST"

    def test_ipfs_uri_format(self) -> None:
        """ipfs_uri() returns an ipfs:// URI."""
        client, _ = _make_client()

        uri = client.ipfs_uri("QmTEST")

        assert uri == "ipfs://QmTEST"

    def test_gateway_url_strips_trailing_slash(self) -> None:
        """Trailing slashes on the gateway URL are stripped during construction."""
        client, _ = _make_client(gateway_url="https://gw.example.com/")

        url = client.gateway_url_for("QmTEST")

        assert url == "https://gw.example.com/ipfs/QmTEST"


# ---------------------------------------------------------------------------
# ModelInteractionService.pin_model
# ---------------------------------------------------------------------------


class TestPinModel:
    """Test that pin_model creates an ORM record and calls ipfs.pin_add."""

    @pytest.mark.asyncio
    async def test_pin_model_creates_orm_and_calls_ipfs(self) -> None:
        """pin_model persists a pin record and triggers ipfs.pin_add."""
        from built.application.models.interactions import ModelInteractionService
        from built.domain.models.ports import ModelRepositoryPort

        pin_instance = MagicMock()
        pin_factory = MagicMock(return_value=pin_instance)

        repo = MagicMock()
        repo.add_pin = AsyncMock(return_value=pin_instance)

        ipfs = MagicMock()
        ipfs.pin_add = AsyncMock(return_value=None)

        settings = MagicMock()
        settings.base_url = "https://built.club"

        svc = ModelInteractionService(
            model_repo=repo,
            ipfs=ipfs,
            settings=settings,
            pin_factory=pin_factory,
        )

        await svc.pin_model(
            actor_id="https://built.club/users/leo",
            model_version_id="https://built.club/users/leo/bracket/v/1",
            activity_id="https://built.club/activities/abc",
            ipfs_cid="QmPINNED",
        )

        repo.add_pin.assert_awaited_once()
        ipfs.pin_add.assert_awaited_once_with("QmPINNED")

    @pytest.mark.asyncio
    async def test_pin_model_raises_on_duplicate(self) -> None:
        """pin_model raises ValueError when the actor has already pinned the version."""
        from sqlalchemy.exc import IntegrityError

        from built.application.models.interactions import ModelInteractionService

        repo = MagicMock()
        repo.add_pin = AsyncMock(
            side_effect=IntegrityError(None, None, Exception("uq_pin"))
        )

        ipfs = MagicMock()
        ipfs.pin_add = AsyncMock()

        settings = MagicMock()
        settings.base_url = "https://built.club"

        svc = ModelInteractionService(
            model_repo=repo,
            ipfs=ipfs,
            settings=settings,
            pin_factory=MagicMock(return_value=MagicMock()),
        )

        with pytest.raises(ValueError, match="already pinned"):
            await svc.pin_model(
                actor_id="https://built.club/users/leo",
                model_version_id="https://built.club/users/leo/bracket/v/1",
                activity_id="https://built.club/activities/abc",
                ipfs_cid="QmPINNED",
            )
