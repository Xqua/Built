from collections.abc import AsyncGenerator
from typing import Annotated

from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from built.infrastructure.db.repositories.actors import ActorRepository
from built.infrastructure.db.repositories.comments import CommentRepository
from built.infrastructure.db.repositories.exports import ExportRepository
from built.infrastructure.db.repositories.feeds import FeedsRepository
from built.infrastructure.db.repositories.inbox import InboxRepository
from built.infrastructure.db.repositories.models import ModelRepository
from built.infrastructure.db.repositories.moderation import ModerationRepository
from built.infrastructure.db.repositories.notifications import NotificationRepository
from built.infrastructure.db.repositories.collections import CollectionRepository
from built.infrastructure.db.repositories.relay import RelayRepository
from built.infrastructure.db.session import get_db

# Primary session dependency — yields an AsyncSession for the request lifetime.
DatabaseDep = Annotated[AsyncSession, Depends(get_db)]


async def get_actor_repository(db: DatabaseDep) -> AsyncGenerator[ActorRepository, None]:
    yield ActorRepository(db)


async def get_model_repository(db: DatabaseDep) -> AsyncGenerator[ModelRepository, None]:
    yield ModelRepository(db)


async def get_inbox_repository(db: DatabaseDep) -> AsyncGenerator[InboxRepository, None]:
    yield InboxRepository(db)


async def get_moderation_repository(
    db: DatabaseDep,
) -> AsyncGenerator[ModerationRepository, None]:
    yield ModerationRepository(db)


async def get_feeds_repository(db: DatabaseDep) -> AsyncGenerator[FeedsRepository, None]:
    yield FeedsRepository(db)


async def get_notification_repository(
    db: DatabaseDep,
) -> AsyncGenerator[NotificationRepository, None]:
    yield NotificationRepository(db)


async def get_comment_repository(db: DatabaseDep) -> AsyncGenerator[CommentRepository, None]:
    yield CommentRepository(db)


async def get_export_repository(db: DatabaseDep) -> AsyncGenerator[ExportRepository, None]:
    yield ExportRepository(db)


async def get_relay_repository(db: DatabaseDep) -> AsyncGenerator[RelayRepository, None]:
    yield RelayRepository(db)


async def get_collection_repository(
    db: DatabaseDep,
) -> AsyncGenerator[CollectionRepository, None]:
    yield CollectionRepository(db)


# Typed dependency aliases for use in route signatures.
ActorRepoDep = Annotated[ActorRepository, Depends(get_actor_repository)]
ModelRepoDep = Annotated[ModelRepository, Depends(get_model_repository)]
InboxRepoDep = Annotated[InboxRepository, Depends(get_inbox_repository)]
ModerationRepoDep = Annotated[ModerationRepository, Depends(get_moderation_repository)]
FeedsRepoDep = Annotated[FeedsRepository, Depends(get_feeds_repository)]
NotificationRepoDep = Annotated[NotificationRepository, Depends(get_notification_repository)]
CommentRepoDep = Annotated[CommentRepository, Depends(get_comment_repository)]
ExportRepoDep = Annotated[ExportRepository, Depends(get_export_repository)]
RelayRepoDep = Annotated[RelayRepository, Depends(get_relay_repository)]
CollectionRepoDep = Annotated[CollectionRepository, Depends(get_collection_repository)]
