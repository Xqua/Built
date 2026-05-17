import base64
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from built.infrastructure.db.models import ActorORM, FollowORM


def _encode_cursor(ts: datetime, row_id: str) -> str:
    """Encode a (timestamp, id) pair as a base64url cursor token."""
    raw = f"{ts.isoformat()}|{row_id}"
    return base64.urlsafe_b64encode(raw.encode()).decode()


def _decode_cursor(cursor: str) -> tuple[datetime, str]:
    """Decode a base64url cursor token into (timestamp, id)."""
    raw = base64.urlsafe_b64decode(cursor.encode()).decode()
    ts_str, row_id = raw.split("|", 1)
    return datetime.fromisoformat(ts_str), row_id


class ActorRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_by_id(self, actor_id: str) -> ActorORM | None:
        result = await self.session.execute(select(ActorORM).where(ActorORM.id == actor_id))
        return result.scalar_one_or_none()

    async def get_by_username_domain(self, username: str, domain: str) -> ActorORM | None:
        result = await self.session.execute(
            select(ActorORM).where(ActorORM.username == username, ActorORM.domain == domain)
        )
        return result.scalar_one_or_none()

    async def get_local_by_username(self, username: str) -> ActorORM | None:
        result = await self.session.execute(
            select(ActorORM).where(ActorORM.username == username, ActorORM.is_local.is_(True))
        )
        return result.scalar_one_or_none()

    async def create(self, actor: ActorORM) -> ActorORM:
        self.session.add(actor)
        await self.session.flush()
        await self.session.refresh(actor)
        return actor

    async def update(self, actor: ActorORM) -> ActorORM:
        # Actor is already tracked in the session; flush writes the pending changes.
        await self.session.flush()
        await self.session.refresh(actor)
        return actor

    async def get_followers(self, actor_id: str, limit: int, cursor: str | None) -> list[ActorORM]:
        """Return actors that follow actor_id, keyed-set paginated by (created_at, follower_id)."""
        stmt = (
            select(ActorORM)
            .join(FollowORM, FollowORM.follower_id == ActorORM.id)
            .where(FollowORM.following_id == actor_id)
            .order_by(FollowORM.created_at, FollowORM.follower_id)
            .limit(limit)
        )
        if cursor is not None:
            after_ts, after_id = _decode_cursor(cursor)
            stmt = stmt.where(
                (FollowORM.created_at > after_ts)
                | ((FollowORM.created_at == after_ts) & (FollowORM.follower_id > after_id))
            )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def get_following(self, actor_id: str, limit: int, cursor: str | None) -> list[ActorORM]:
        """Return actors that actor_id follows, paginated by (created_at, following_id)."""
        stmt = (
            select(ActorORM)
            .join(FollowORM, FollowORM.following_id == ActorORM.id)
            .where(FollowORM.follower_id == actor_id)
            .order_by(FollowORM.created_at, FollowORM.following_id)
            .limit(limit)
        )
        if cursor is not None:
            after_ts, after_id = _decode_cursor(cursor)
            stmt = stmt.where(
                (FollowORM.created_at > after_ts)
                | ((FollowORM.created_at == after_ts) & (FollowORM.following_id > after_id))
            )
        result = await self.session.execute(stmt)
        return list(result.scalars().all())

    async def add_follow(self, follow: FollowORM) -> FollowORM:
        self.session.add(follow)
        await self.session.flush()
        await self.session.refresh(follow)
        return follow

    async def remove_follow(self, follower_id: str, following_id: str) -> None:
        result = await self.session.execute(
            select(FollowORM).where(
                FollowORM.follower_id == follower_id,
                FollowORM.following_id == following_id,
            )
        )
        follow = result.scalar_one_or_none()
        if follow is not None:
            await self.session.delete(follow)
            await self.session.flush()

    async def is_following(self, follower_id: str, following_id: str) -> bool:
        result = await self.session.execute(
            select(FollowORM).where(
                FollowORM.follower_id == follower_id,
                FollowORM.following_id == following_id,
            )
        )
        return result.scalar_one_or_none() is not None
