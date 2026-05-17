"""Additional unit tests for InboxHandlerService — covers missing branches."""

from unittest.mock import AsyncMock

import pytest

from built.application.federation.receive import InboxHandlerService


@pytest.mark.asyncio
async def test_handle_inbox_post_delegates_to_processor() -> None:
    """handle_inbox_post returns whatever the processor returns."""
    processor = AsyncMock()
    processor.process.return_value = (202, "accepted")

    svc = InboxHandlerService(processor=processor)

    status, msg = await svc.handle_inbox_post(
        session=object(),
        method="POST",
        path="/users/alice/inbox",
        headers={"content-type": "application/activity+json"},
        body=b'{"type":"Follow","id":"https://remote/1"}',
    )

    assert status == 202
    assert msg == "accepted"
    processor.process.assert_awaited_once()


@pytest.mark.asyncio
async def test_handle_inbox_post_passes_all_args_to_processor() -> None:
    """handle_inbox_post passes all arguments through unchanged."""
    processor = AsyncMock()
    processor.process.return_value = (200, "already processed")

    svc = InboxHandlerService(processor=processor)

    session = object()
    headers = {"signature": "keyId=...", "content-type": "application/json"}
    body = b'{"id":"x"}'

    await svc.handle_inbox_post(
        session=session,
        method="POST",
        path="/users/bob/inbox",
        headers=headers,
        body=body,
    )

    call_kwargs = processor.process.call_args.kwargs
    assert call_kwargs["session"] is session
    assert call_kwargs["method"] == "POST"
    assert call_kwargs["path"] == "/users/bob/inbox"
    assert call_kwargs["headers"] is headers
    assert call_kwargs["body"] is body


@pytest.mark.asyncio
async def test_handle_inbox_post_signature_invalid() -> None:
    """handle_inbox_post forwards 401 from processor for invalid signatures."""
    processor = AsyncMock()
    processor.process.return_value = (401, "signature invalid")

    svc = InboxHandlerService(processor=processor)

    status, msg = await svc.handle_inbox_post(
        session=object(),
        method="POST",
        path="/users/alice/inbox",
        headers={},
        body=b"{}",
    )

    assert status == 401
    assert msg == "signature invalid"


@pytest.mark.asyncio
async def test_handle_inbox_post_malformed_body() -> None:
    """handle_inbox_post forwards 422 for malformed AP body."""
    processor = AsyncMock()
    processor.process.return_value = (422, "malformed")

    svc = InboxHandlerService(processor=processor)

    status, msg = await svc.handle_inbox_post(
        session=object(),
        method="POST",
        path="/users/alice/inbox",
        headers={},
        body=b"not-json",
    )

    assert status == 422
    assert msg == "malformed"
