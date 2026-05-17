from collections.abc import AsyncGenerator
from typing import Annotated

from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from built.infrastructure.db.repositories.actors import ActorRepository
from built.infrastructure.db.repositories.inbox import InboxRepository
from built.infrastructure.db.repositories.models import ModelRepository
from built.infrastructure.db.repositories.moderation import ModerationRepository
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


# Typed dependency aliases for use in route signatures.
ActorRepoDep = Annotated[ActorRepository, Depends(get_actor_repository)]
ModelRepoDep = Annotated[ModelRepository, Depends(get_model_repository)]
InboxRepoDep = Annotated[InboxRepository, Depends(get_inbox_repository)]
ModerationRepoDep = Annotated[ModerationRepository, Depends(get_moderation_repository)]
