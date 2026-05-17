"""ModerationRepository — actor blocks and instance defederations."""

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from built.infrastructure.db.models import BlockORM, DefederationORM


class ModerationRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def block(self, blocker_id: str, blocked_id: str) -> BlockORM:
        """Record a block.  Idempotent — returns existing row if already blocked."""
        existing = await self.session.execute(
            select(BlockORM).where(
                BlockORM.blocker_id == blocker_id,
                BlockORM.blocked_id == blocked_id,
            )
        )
        row = existing.scalar_one_or_none()
        if row is not None:
            return row

        block = BlockORM(blocker_id=blocker_id, blocked_id=blocked_id)
        self.session.add(block)
        try:
            await self.session.flush()
        except IntegrityError:
            await self.session.rollback()
            # Race — another request created the row concurrently; re-fetch.
            result = await self.session.execute(
                select(BlockORM).where(
                    BlockORM.blocker_id == blocker_id,
                    BlockORM.blocked_id == blocked_id,
                )
            )
            row = result.scalar_one()
            return row
        await self.session.refresh(block)
        return block

    async def unblock(self, blocker_id: str, blocked_id: str) -> None:
        """Remove a block.  No-op if the block does not exist."""
        result = await self.session.execute(
            select(BlockORM).where(
                BlockORM.blocker_id == blocker_id,
                BlockORM.blocked_id == blocked_id,
            )
        )
        block = result.scalar_one_or_none()
        if block is not None:
            await self.session.delete(block)
            await self.session.flush()

    async def is_blocked(self, actor_id: str, target_id: str) -> bool:
        """Return True if actor_id has blocked target_id."""
        result = await self.session.execute(
            select(BlockORM).where(
                BlockORM.blocker_id == actor_id,
                BlockORM.blocked_id == target_id,
            )
        )
        return result.scalar_one_or_none() is not None

    async def defederate_domain(self, domain: str, reason: str | None) -> DefederationORM:
        """Add a domain to the defederation list.  Idempotent."""
        existing = await self.session.execute(
            select(DefederationORM).where(DefederationORM.domain == domain)
        )
        row = existing.scalar_one_or_none()
        if row is not None:
            return row

        defed = DefederationORM(domain=domain, reason=reason)
        self.session.add(defed)
        try:
            await self.session.flush()
        except IntegrityError:
            await self.session.rollback()
            result = await self.session.execute(
                select(DefederationORM).where(DefederationORM.domain == domain)
            )
            row = result.scalar_one()
            return row
        await self.session.refresh(defed)
        return defed

    async def is_defederated(self, domain: str) -> bool:
        """Return True if this domain is in the defederation list."""
        result = await self.session.execute(
            select(DefederationORM).where(DefederationORM.domain == domain)
        )
        return result.scalar_one_or_none() is not None

    async def list_defederations(self) -> list[DefederationORM]:
        """Return all defederated domains, ordered by domain name."""
        result = await self.session.execute(
            select(DefederationORM).order_by(DefederationORM.domain)
        )
        return list(result.scalars().all())
