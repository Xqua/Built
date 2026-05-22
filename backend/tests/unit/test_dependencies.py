"""Unit tests for FastAPI dependency factory functions.

Exercises the dependency functions directly (not via HTTP) to cover the
factory body lines that are otherwise only executed under full DI resolution.
"""

from unittest.mock import AsyncMock, MagicMock

from built.interface.dependencies.actors import get_http_client
from built.interface.dependencies.federation import (
    get_delivery_queue,
    get_federation_send_service,
    get_inbox_handler_service,
    get_inbox_processor,
)


def _make_request_with_state(**state_attrs: object) -> MagicMock:
    """Build a minimal mock Request whose app.state has the given attributes."""
    request = MagicMock()
    for key, value in state_attrs.items():
        setattr(request.app.state, key, value)
    return request


def test_get_http_client_returns_client_from_app_state() -> None:
    """get_http_client returns the http_client stored on app.state."""
    import httpx

    fake_client = httpx.AsyncClient()
    request = _make_request_with_state(http_client=fake_client)
    result = get_http_client(request)
    assert result is fake_client


def test_get_delivery_queue_returns_queue_from_app_state() -> None:
    """get_delivery_queue returns the delivery_queue stored on app.state."""
    fake_queue = MagicMock()
    request = _make_request_with_state(delivery_queue=fake_queue)
    result = get_delivery_queue(request)
    assert result is fake_queue


def test_get_federation_send_service_returns_service() -> None:
    """get_federation_send_service constructs a FederationSendService."""
    from built.application.federation.send import FederationSendService

    actor_repo = AsyncMock()
    delivery_queue = MagicMock()
    result = get_federation_send_service(actor_repo=actor_repo, queue=delivery_queue)
    assert isinstance(result, FederationSendService)


def test_get_inbox_processor_returns_processor() -> None:
    """get_inbox_processor constructs an InboxProcessor."""
    from built.infrastructure.federation.inbox import InboxProcessor

    result = get_inbox_processor(
        actor_repo=AsyncMock(),
        model_repo=AsyncMock(),
        inbox_repo=AsyncMock(),
        http_client=MagicMock(),
        moderation_repo=AsyncMock(),
        notification_repo=AsyncMock(),
        comment_repo=AsyncMock(),
        delivery_queue=MagicMock(),
    )
    assert isinstance(result, InboxProcessor)


def test_get_inbox_handler_service_returns_service() -> None:
    """get_inbox_handler_service wraps an InboxProcessor into InboxHandlerService."""
    from built.application.federation.receive import InboxHandlerService
    from built.infrastructure.federation.inbox import InboxProcessor

    processor = MagicMock(spec=InboxProcessor)
    result = get_inbox_handler_service(processor=processor)
    assert isinstance(result, InboxHandlerService)


# ---------------------------------------------------------------------------
# DB repository generators
# ---------------------------------------------------------------------------


import pytest  # noqa: E402


@pytest.mark.asyncio
async def test_get_actor_repository_yields_repository() -> None:
    """get_actor_repository yields an ActorRepository wrapping the session."""
    from built.infrastructure.db.repositories.actors import ActorRepository
    from built.interface.dependencies.db import get_actor_repository

    fake_db = MagicMock()
    gen = get_actor_repository(fake_db)
    repo = await gen.__anext__()
    assert isinstance(repo, ActorRepository)


@pytest.mark.asyncio
async def test_get_model_repository_yields_repository() -> None:
    """get_model_repository yields a ModelRepository wrapping the session."""
    from built.infrastructure.db.repositories.models import ModelRepository
    from built.interface.dependencies.db import get_model_repository

    fake_db = MagicMock()
    gen = get_model_repository(fake_db)
    repo = await gen.__anext__()
    assert isinstance(repo, ModelRepository)


@pytest.mark.asyncio
async def test_get_inbox_repository_yields_repository() -> None:
    """get_inbox_repository yields an InboxRepository wrapping the session."""
    from built.infrastructure.db.repositories.inbox import InboxRepository
    from built.interface.dependencies.db import get_inbox_repository

    fake_db = MagicMock()
    gen = get_inbox_repository(fake_db)
    repo = await gen.__anext__()
    assert isinstance(repo, InboxRepository)


@pytest.mark.asyncio
async def test_get_moderation_repository_yields_repository() -> None:
    """get_moderation_repository yields a ModerationRepository wrapping the session."""
    from built.infrastructure.db.repositories.moderation import ModerationRepository
    from built.interface.dependencies.db import get_moderation_repository

    fake_db = MagicMock()
    gen = get_moderation_repository(fake_db)
    repo = await gen.__anext__()
    assert isinstance(repo, ModerationRepository)
