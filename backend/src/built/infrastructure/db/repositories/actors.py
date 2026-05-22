import base64
import re
from datetime import UTC, datetime

from sqlalchemy import delete, func, or_, select, text, update
from sqlalchemy.ext.asyncio import AsyncSession

from built.infrastructure.db.models import ActorORM, FollowORM, ModelORM, NotificationORM, PinORM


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

    async def get_by_username_any(self, username: str) -> ActorORM | None:
        """Return an actor by username, preferring local. Allows the profile
        endpoint to resolve remote-authored actors that have been materialised
        as shadow rows via federation."""
        result = await self.session.execute(
            select(ActorORM)
            .where(ActorORM.username == username)
            .order_by(ActorORM.is_local.desc())
            .limit(1)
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

    async def record_follow(
        self, follower_id: str, following_id: str, activity_id: str
    ) -> bool:
        """Idempotently record a follow relationship. Returns True if a new row
        was inserted, False if the follow already existed. Used by the local
        POST /follow handler to avoid the AP roundtrip delay before the row
        appears in the DB."""
        if await self.is_following(follower_id, following_id):
            return False
        await self.add_follow(
            FollowORM(
                follower_id=follower_id,
                following_id=following_id,
                activity_id=activity_id,
            )
        )
        return True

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

    async def update_profile(
        self,
        actor_id: str,
        display_name: str | None = None,
        bio: str | None = None,
        avatar_url: str | None = None,
    ) -> ActorORM | None:
        """Partial update — only columns with non-None values are written."""
        candidates = {
            "display_name": display_name,
            "bio": bio,
            "avatar_url": avatar_url,
        }
        fields = {k: v for k, v in candidates.items() if v is not None}
        if fields:
            await self.session.execute(
                update(ActorORM).where(ActorORM.id == actor_id).values(**fields)
            )
            await self.session.flush()
        result = await self.session.execute(select(ActorORM).where(ActorORM.id == actor_id))
        return result.scalar_one_or_none()

    async def update_intent(self, actor_id: str, intent: str) -> None:
        """Set the actor's onboarding intent field."""
        await self.session.execute(
            update(ActorORM).where(ActorORM.id == actor_id).values(intent=intent)
        )
        await self.session.flush()

    async def update_settings_json(self, actor_id: str, settings_json_str: str) -> None:
        """Overwrite the full settings_json blob for an actor."""
        await self.session.execute(
            update(ActorORM).where(ActorORM.id == actor_id).values(settings_json=settings_json_str)
        )
        await self.session.flush()

    async def soft_delete_actor(self, actor_id: str) -> None:
        """Soft-delete an actor: set deleted_at and tombstone all their models.

        Also hard-deletes FollowORM, PinORM, and NotificationORM rows where the
        actor is the follower/pinner/recipient — these have no tombstone value.
        """
        now = datetime.now(UTC)
        # Soft-delete the actor row.
        await self.session.execute(
            update(ActorORM).where(ActorORM.id == actor_id).values(deleted_at=now)
        )
        # Soft-delete all models authored by this actor.
        await self.session.execute(
            update(ModelORM)
            .where(ModelORM.author_id == actor_id, ModelORM.deleted_at.is_(None))
            .values(deleted_at=now)
        )
        # Hard-delete follows where the actor is the follower (outbound follows).
        await self.session.execute(
            delete(FollowORM).where(FollowORM.follower_id == actor_id)
        )
        # Hard-delete pins belonging to the actor.
        await self.session.execute(
            delete(PinORM).where(PinORM.actor_id == actor_id)
        )
        # Hard-delete notifications where the actor is the recipient.
        await self.session.execute(
            delete(NotificationORM).where(NotificationORM.recipient_actor_id == actor_id)
        )
        await self.session.flush()

    async def search(
        self,
        query: str | None,
        limit: int,
        cursor: str | None,
    ) -> tuple[list[ActorORM], int]:
        """Fuzzy search actors by username, display_name, and bio."""
        base_where = ActorORM.deleted_at.is_(None)
        stmt = select(ActorORM).where(base_where)
        count_stmt = select(func.count()).select_from(ActorORM).where(base_where)

        if query:
            try:
                bind = self.session.sync_session.get_bind()  # type: ignore[attr-defined, unused-ignore]
                dialect_name: str = bind.dialect.name
            except Exception:
                dialect_name = ""

            if dialect_name == "postgresql":
                search_col = (
                    ActorORM.username + " " + ActorORM.display_name + " "
                    + func.coalesce(ActorORM.bio, "")
                )
                tsvec = func.to_tsvector("english", search_col)
                _words = [re.sub(r"[^a-zA-Z0-9]", "", w) for w in query.split() if w.strip()]
                _words = [w for w in _words if w]
                if _words:
                    tsquery = func.to_tsquery("english", " & ".join(f"{w}:*" for w in _words))
                else:
                    tsquery = func.plainto_tsquery("english", query)
                text_filter = or_(
                    tsvec.op("@@")(tsquery),
                    func.word_similarity(query, ActorORM.username) > 0.25,
                    func.word_similarity(query, ActorORM.display_name) > 0.25,
                )
            else:
                like_term = f"%{query}%"
                text_filter = (
                    ActorORM.username.ilike(like_term)
                    | ActorORM.display_name.ilike(like_term)
                    | ActorORM.bio.ilike(like_term)
                )
            stmt = stmt.where(text_filter)
            count_stmt = count_stmt.where(text_filter)

        stmt = stmt.order_by(ActorORM.created_at.desc(), ActorORM.id)

        if cursor is not None:
            after_ts, after_id = _decode_cursor(cursor)
            stmt = stmt.where(
                (ActorORM.created_at < after_ts)
                | ((ActorORM.created_at == after_ts) & (ActorORM.id > after_id))
            )

        stmt = stmt.limit(limit)
        results = await self.session.execute(stmt)
        total_result = await self.session.execute(count_stmt)
        return list(results.scalars().all()), int(total_result.scalar_one())

    async def count_local_actors(self) -> int:
        """Return the number of local actors (non-deleted)."""
        result = await self.session.execute(
            select(func.count()).select_from(ActorORM).where(ActorORM.is_local.is_(True))
        )
        return result.scalar_one()

    async def count_remote_peers(self) -> int:
        """Return the number of distinct remote domains with known actors."""
        result = await self.session.execute(
            select(func.count(func.distinct(ActorORM.domain)))
            .select_from(ActorORM)
            .where(ActorORM.is_local.is_(False))  # noqa: E712
        )
        return result.scalar_one()

    async def get_actor_counts(
        self,
        actor_id: str,
        viewer_actor_id: str | None = None,
    ) -> dict[str, int | bool | None]:
        """Return all profile counts in a single round-trip.

        Uses scalar subqueries so the database computes everything at once.
        ``viewer_actor_id`` controls the ``is_following`` field:
        - None  → is_following is NULL (unauthenticated)
        - str   → is_following is True/False based on the follows table
        """
        # remix_count joins model_versions because derived_from_url lives there,
        # not on models.  DISTINCT model_id avoids double-counting multi-version remixes.
        sql = text("""
            SELECT
                (SELECT COUNT(*) FROM models
                 WHERE author_id = :actor_id AND deleted_at IS NULL
                ) AS model_count,
                (SELECT COUNT(*) FROM builds
                 WHERE builder_id = :actor_id
                ) AS build_count,
                (SELECT COUNT(DISTINCT mv.model_id)
                 FROM model_versions mv
                 JOIN models m ON mv.model_id = m.id
                 WHERE m.author_id = :actor_id
                   AND mv.derived_from_url IS NOT NULL
                   AND m.deleted_at IS NULL
                ) AS remix_count,
                (SELECT COUNT(*) FROM follows
                 WHERE following_id = :actor_id
                ) AS follower_count,
                (SELECT COUNT(*) FROM follows
                 WHERE follower_id = :actor_id
                ) AS following_count,
                CASE WHEN CAST(:viewer_actor_id AS TEXT) IS NOT NULL THEN
                    EXISTS(
                        SELECT 1 FROM follows
                        WHERE follower_id = CAST(:viewer_actor_id AS TEXT)
                          AND following_id = :actor_id
                    )
                ELSE NULL END AS is_following
        """)
        result = await self.session.execute(
            sql,
            {"actor_id": actor_id, "viewer_actor_id": viewer_actor_id},
        )
        row = result.mappings().one()
        return {
            "model_count": int(row["model_count"]),
            "build_count": int(row["build_count"]),
            "remix_count": int(row["remix_count"]),
            "follower_count": int(row["follower_count"]),
            "following_count": int(row["following_count"]),
            "is_following": bool(row["is_following"]) if row["is_following"] is not None else None,
        }
