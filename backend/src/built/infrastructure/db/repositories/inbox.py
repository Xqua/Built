from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from built.infrastructure.db.models import InboxItemORM


class InboxRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_by_activity_id(self, activity_id: str) -> InboxItemORM | None:
        result = await self.session.execute(
            select(InboxItemORM).where(InboxItemORM.activity_id == activity_id)
        )
        return result.scalar_one_or_none()

    async def create(self, item: InboxItemORM) -> InboxItemORM:
        self.session.add(item)
        await self.session.flush()
        await self.session.refresh(item)
        return item

    async def mark_processed(self, activity_id: str) -> None:
        result = await self.session.execute(
            select(InboxItemORM).where(InboxItemORM.activity_id == activity_id)
        )
        item = result.scalar_one_or_none()
        if item is not None:
            item.processed = True
            await self.session.flush()
