"""Dependency factories for federation send and receive layers."""

from typing import Annotated

from fastapi import Depends, Request

from built.application.federation.receive import InboxHandlerService
from built.application.federation.send import FederationSendService
from built.infrastructure.federation.delivery import DeliveryQueue
from built.infrastructure.federation.inbox import InboxProcessor
from built.interface.dependencies.actors import HttpClientDep
from built.interface.dependencies.config import settings
from built.interface.dependencies.db import (
    ActorRepoDep,
    CommentRepoDep,
    InboxRepoDep,
    ModelRepoDep,
    ModerationRepoDep,
    NotificationRepoDep,
)


def get_delivery_queue(request: Request) -> DeliveryQueue:
    """Return the shared DeliveryQueue from app state (created during lifespan)."""
    queue: DeliveryQueue = request.app.state.delivery_queue
    return queue


DeliveryQueueDep = Annotated[DeliveryQueue, Depends(get_delivery_queue)]


def get_federation_send_service(
    actor_repo: ActorRepoDep,
    queue: DeliveryQueueDep,
) -> FederationSendService:
    return FederationSendService(
        actor_repo=actor_repo,  # type: ignore[arg-type]
        delivery_queue=queue,  # type: ignore[arg-type]
    )


FederationSendDep = Annotated[FederationSendService, Depends(get_federation_send_service)]


# Module-level singleton key cache: maps keyId URL → (pem, fetched_at_monotonic).
# A plain dict is sufficient for v0.1; no Redis cache needed per playbook §5.
_key_cache: dict[str, tuple[str, float]] = {}


def get_inbox_processor(
    actor_repo: ActorRepoDep,
    model_repo: ModelRepoDep,
    inbox_repo: InboxRepoDep,
    http_client: HttpClientDep,
    moderation_repo: ModerationRepoDep,
    notification_repo: NotificationRepoDep,
    comment_repo: CommentRepoDep,
    delivery_queue: DeliveryQueueDep,
) -> InboxProcessor:
    return InboxProcessor(
        actor_repo=actor_repo,
        model_repo=model_repo,
        inbox_repo=inbox_repo,
        http_client=http_client,
        key_cache=_key_cache,
        moderation_repo=moderation_repo,
        notification_repo=notification_repo,
        comment_repo=comment_repo,
        delivery_queue=delivery_queue,
        base_url=settings.base_url,
    )


InboxProcessorDep = Annotated[InboxProcessor, Depends(get_inbox_processor)]


def get_inbox_handler_service(processor: InboxProcessorDep) -> InboxHandlerService:
    return InboxHandlerService(processor=processor)  # type: ignore[arg-type]


InboxHandlerServiceDep = Annotated[InboxHandlerService, Depends(get_inbox_handler_service)]
