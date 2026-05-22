import base64
import re
from datetime import datetime

from sqlalchemy import exists, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from built.infrastructure.db.models import (
    ActorORM,
    BookmarkORM,
    BuildORM,
    LikeORM,
    MirrorORM,
    ModelORM,
    ModelVersionORM,
    PinORM,
    TagORM,
)


def _encode_cursor(ts: datetime, row_id: str) -> str:
    """Encode a (published_at, id) pair as a base64url cursor token."""
    raw = f"{ts.isoformat()}|{row_id}"
    return base64.urlsafe_b64encode(raw.encode()).decode()


def _decode_cursor(cursor: str) -> tuple[datetime, str]:
    """Decode a base64url cursor token into (published_at, id)."""
    raw = base64.urlsafe_b64decode(cursor.encode()).decode()
    ts_str, row_id = raw.split("|", 1)
    return datetime.fromisoformat(ts_str), row_id


class ModelRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def get_by_id(self, model_id: str) -> ModelORM | None:
        result = await self.session.execute(select(ModelORM).where(ModelORM.id == model_id))
        return result.scalar_one_or_none()

    async def get_by_author_slug(self, author_id: str, slug: str) -> ModelORM | None:
        result = await self.session.execute(
            select(ModelORM).where(ModelORM.author_id == author_id, ModelORM.slug == slug)
        )
        return result.scalar_one_or_none()

    async def get_by_username_slug(
        self, username: str, slug: str
    ) -> tuple[ModelORM, ActorORM] | None:
        """Resolve (model, author) by author's username + slug.

        Allows cross-instance write endpoints to address remote-authored models
        through the local instance: e.g. Bob@B liking Alice@A's `cube` model
        sends ``POST /users/alice/cube/like`` to B, and B locates the shadow
        ModelORM row whose author is the remote Alice actor.

        Prefers local actor when multiple actors share a username (defensive —
        usernames are unique per (username, domain) so collisions only arise
        across instances).
        """
        result = await self.session.execute(
            select(ModelORM, ActorORM)
            .join(ActorORM, ActorORM.id == ModelORM.author_id)
            .where(ActorORM.username == username, ModelORM.slug == slug)
            .order_by(ActorORM.is_local.desc())
            .limit(1)
        )
        row = result.first()
        return (row[0], row[1]) if row else None

    async def create(self, model: ModelORM) -> ModelORM:
        self.session.add(model)
        await self.session.flush()
        await self.session.refresh(model)
        return model

    async def get_version(self, model_id: str, version_number: int) -> ModelVersionORM | None:
        result = await self.session.execute(
            select(ModelVersionORM).where(
                ModelVersionORM.model_id == model_id,
                ModelVersionORM.version_number == version_number,
            )
        )
        return result.scalar_one_or_none()

    async def get_latest_version(self, model_id: str) -> ModelVersionORM | None:
        result = await self.session.execute(
            select(ModelVersionORM)
            .where(ModelVersionORM.model_id == model_id)
            .order_by(ModelVersionORM.version_number.desc())
            .limit(1)
        )
        return result.scalar_one_or_none()

    async def create_version(self, version: ModelVersionORM) -> ModelVersionORM:
        self.session.add(version)
        await self.session.flush()
        await self.session.refresh(version)
        return version

    async def get_next_version_number(self, model_id: str) -> int:
        """Return the next sequential version number for a model (1-indexed)."""
        result = await self.session.execute(
            select(func.max(ModelVersionORM.version_number)).where(
                ModelVersionORM.model_id == model_id
            )
        )
        current_max: int | None = result.scalar_one_or_none()
        return 1 if current_max is None else current_max + 1

    async def search(
        self,
        query: str | None,
        format: list[str] | None,
        license: list[str] | None,
        limit: int,
        cursor: str | None,
        has_builds: bool = False,
        has_remixes: bool = False,
        parametric: bool = False,
    ) -> tuple[list[ModelORM], int]:
        """Full-text search over title + description.

        Uses PostgreSQL tsvector when available.  Falls back to a case-insensitive
        LIKE filter against SQLite (and any other backend that does not support
        ``plainto_tsquery``).  The fallback is used in federation smoke tests which
        run against in-memory SQLite; integration tests use real Postgres.

        Returns (results, total_count). Cursor paginates by (created_at, id).
        """
        # Detect the backend dialect from the underlying sync session's bind.
        # AsyncSession wraps a sync Session; the sync session exposes get_bind().
        try:
            bind = self.session.sync_session.get_bind()  # type: ignore[attr-defined, unused-ignore]
            dialect_name: str = bind.dialect.name
        except Exception:
            dialect_name = ""

        base_filter: object | None = None  # None = no text filter (return all models)
        order_by = [ModelORM.created_at.desc(), ModelORM.id]

        if query:  # non-empty query — apply FTS or ILIKE
            if dialect_name == "postgresql":
                tsvec = func.to_tsvector("english", ModelORM.title + " " + ModelORM.description)
                # Prefix tsquery: append :* per word so "bra" matches "bracket"
                _words = [re.sub(r"[^a-zA-Z0-9]", "", w) for w in query.split() if w.strip()]
                _words = [w for w in _words if w]
                if _words:
                    tsquery = func.to_tsquery("english", " & ".join(f"{w}:*" for w in _words))
                else:
                    tsquery = func.plainto_tsquery("english", query)
                # Combine prefix FTS with trigram similarity (pg_trgm) for typo tolerance
                base_filter = or_(
                    tsvec.op("@@")(tsquery),
                    func.word_similarity(query, ModelORM.title) > 0.25,
                    func.word_similarity(query, ModelORM.description) > 0.25,
                )
                order_by = [
                    func.ts_rank(tsvec, tsquery).desc(),
                    ModelORM.created_at.desc(),
                    ModelORM.id,
                ]
            else:
                like_term = f"%{query}%"
                base_filter = ModelORM.title.ilike(like_term) | ModelORM.description.ilike(
                    like_term
                )

        if base_filter is not None:
            stmt = select(ModelORM).where(base_filter)  # type: ignore[arg-type]
            count_stmt = select(func.count()).select_from(ModelORM).where(base_filter)  # type: ignore[arg-type]
        else:
            stmt = select(ModelORM)
            count_stmt = select(func.count()).select_from(ModelORM)

        if format:
            stmt = stmt.where(ModelORM.format.in_(format))
            count_stmt = count_stmt.where(ModelORM.format.in_(format))
        if license:
            stmt = stmt.where(ModelORM.license.in_(license))
            count_stmt = count_stmt.where(ModelORM.license.in_(license))
        if has_builds:
            builds_exist = exists().where(
                (ModelVersionORM.model_id == ModelORM.id)
                & ModelVersionORM.id.in_(
                    select(BuildORM.model_version_id)
                )
            )
            stmt = stmt.where(builds_exist)
            count_stmt = count_stmt.where(builds_exist)
        if has_remixes:
            # A parent model has remixes when at least one other model version
            # has a derived_from_url that contains this model's id.
            remixes_exist = exists().where(
                ModelVersionORM.derived_from_url.contains(ModelORM.id)
            )
            stmt = stmt.where(remixes_exist)
            count_stmt = count_stmt.where(remixes_exist)
        if parametric:
            stmt = stmt.where(ModelORM.is_parametric == True)  # noqa: E712
            count_stmt = count_stmt.where(ModelORM.is_parametric == True)  # noqa: E712

        stmt = stmt.order_by(*order_by)

        if cursor is not None:
            after_ts, after_id = _decode_cursor(cursor)
            stmt = stmt.where(
                (ModelORM.created_at < after_ts)
                | ((ModelORM.created_at == after_ts) & (ModelORM.id > after_id))
            )

        stmt = stmt.limit(limit)

        results = await self.session.execute(stmt)
        total_result = await self.session.execute(count_stmt)
        total: int = total_result.scalar_one()

        return list(results.scalars().all()), total

    async def search_builds(
        self,
        query: str | None,
        limit: int,
        cursor: str | None,
    ) -> tuple[list[tuple[BuildORM, ActorORM, ModelORM]], int]:
        """Search builds by notes, material, machine, and associated model title."""
        stmt = (
            select(BuildORM, ActorORM, ModelORM)
            .join(ActorORM, ActorORM.id == BuildORM.builder_id)
            .join(ModelVersionORM, ModelVersionORM.id == BuildORM.model_version_id)
            .join(ModelORM, ModelORM.id == ModelVersionORM.model_id)
            .where(ModelORM.deleted_at.is_(None))
        )
        count_stmt = (
            select(func.count())
            .select_from(BuildORM)
            .join(ModelVersionORM, ModelVersionORM.id == BuildORM.model_version_id)
            .join(ModelORM, ModelORM.id == ModelVersionORM.model_id)
            .where(ModelORM.deleted_at.is_(None))
        )

        if query:
            try:
                bind = self.session.sync_session.get_bind()  # type: ignore[attr-defined, unused-ignore]
                dialect_name: str = bind.dialect.name
            except Exception:
                dialect_name = ""

            if dialect_name == "postgresql":
                search_col = (
                    func.coalesce(BuildORM.notes, "") + " "
                    + func.coalesce(BuildORM.material, "") + " "
                    + func.coalesce(BuildORM.machine, "") + " "
                    + ModelORM.title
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
                    func.word_similarity(query, ModelORM.title) > 0.25,
                )
            else:
                like_term = f"%{query}%"
                text_filter = (
                    ModelORM.title.ilike(like_term)
                    | BuildORM.notes.ilike(like_term)
                    | BuildORM.material.ilike(like_term)
                    | BuildORM.machine.ilike(like_term)
                )
            stmt = stmt.where(text_filter)
            count_stmt = count_stmt.where(text_filter)

        stmt = stmt.order_by(BuildORM.created_at.desc(), BuildORM.id)

        if cursor is not None:
            after_ts, after_id = _decode_cursor(cursor)
            stmt = stmt.where(
                (BuildORM.created_at < after_ts)
                | ((BuildORM.created_at == after_ts) & (BuildORM.id > after_id))
            )

        stmt = stmt.limit(limit)
        rows = await self.session.execute(stmt)
        total_result = await self.session.execute(count_stmt)
        return [(b, a, m) for b, a, m in rows.all()], int(total_result.scalar_one())

    async def search_tags(
        self,
        query: str | None,
        limit: int,
    ) -> tuple[list[tuple[str, int]], int]:
        """Return (tag_name, model_count) pairs matching query, ordered by count desc."""
        try:
            bind = self.session.sync_session.get_bind()  # type: ignore[attr-defined, unused-ignore]
            dialect_name: str = bind.dialect.name
        except Exception:
            dialect_name = ""

        stmt = (
            select(TagORM.name, func.count(TagORM.model_id).label("cnt"))
            .group_by(TagORM.name)
            .order_by(func.count(TagORM.model_id).desc(), TagORM.name)
        )

        if query:
            if dialect_name == "postgresql":
                stmt = stmt.where(
                    or_(
                        TagORM.name.ilike(f"%{query}%"),
                        func.word_similarity(query, TagORM.name) > 0.3,
                    )
                )
            else:
                stmt = stmt.where(TagORM.name.ilike(f"%{query}%"))

        count_stmt = select(func.count()).select_from(stmt.subquery())
        total_result = await self.session.execute(count_stmt)
        total = int(total_result.scalar_one())

        rows = await self.session.execute(stmt.limit(limit))
        return [(name, int(cnt)) for name, cnt in rows.all()], total

    async def add_build(self, build: BuildORM) -> BuildORM:
        self.session.add(build)
        await self.session.flush()
        await self.session.refresh(build)
        return build

    async def get_build_count(self, model_version_id: str) -> int:
        result = await self.session.execute(
            select(func.count())
            .select_from(BuildORM)
            .where(BuildORM.model_version_id == model_version_id)
        )
        return result.scalar_one()

    async def add_pin(self, pin: PinORM) -> PinORM:
        self.session.add(pin)
        await self.session.flush()
        await self.session.refresh(pin)
        return pin

    async def get_pin_count(self, model_version_id: str) -> int:
        result = await self.session.execute(
            select(func.count())
            .select_from(PinORM)
            .where(PinORM.model_version_id == model_version_id)
        )
        return result.scalar_one()

    async def get_like_count(self, model_id: str) -> int:
        result = await self.session.execute(
            select(func.count())
            .select_from(LikeORM)
            .where(LikeORM.object_uri == model_id)
        )
        return result.scalar_one()

    async def viewer_liked(self, model_id: str, viewer_actor_id: str) -> bool:
        result = await self.session.execute(
            select(
                exists().where(
                    LikeORM.actor_id == viewer_actor_id,
                    LikeORM.object_uri == model_id,
                )
            )
        )
        return bool(result.scalar())

    async def viewer_pinned(self, model_version_id: str, viewer_actor_id: str) -> bool:
        result = await self.session.execute(
            select(
                exists().where(
                    PinORM.actor_id == viewer_actor_id,
                    PinORM.model_version_id == model_version_id,
                )
            )
        )
        return bool(result.scalar())

    async def viewer_bookmarked(self, model_id: str, viewer_actor_id: str) -> bool:
        result = await self.session.execute(
            select(
                exists().where(
                    BookmarkORM.actor_id == viewer_actor_id,
                    BookmarkORM.object_uri == model_id,
                )
            )
        )
        return bool(result.scalar())

    async def add_mirror(self, mirror: MirrorORM) -> MirrorORM:
        self.session.add(mirror)
        await self.session.flush()
        await self.session.refresh(mirror)
        return mirror

    async def add_tag(self, tag: TagORM) -> TagORM:
        self.session.add(tag)
        await self.session.flush()
        await self.session.refresh(tag)
        return tag

    async def get_tags(self, model_id: str) -> list[str]:
        """Return tag names for the given model, sorted alphabetically."""
        result = await self.session.execute(
            select(TagORM.name).where(TagORM.model_id == model_id).order_by(TagORM.name)
        )
        return list(result.scalars().all())

    async def list_versions(self, model_id: str) -> list[ModelVersionORM]:
        """Return all versions for a model, newest first."""
        result = await self.session.execute(
            select(ModelVersionORM)
            .where(ModelVersionORM.model_id == model_id)
            .order_by(ModelVersionORM.version_number.desc())
        )
        return list(result.scalars().all())

    async def soft_delete(self, model: ModelORM) -> ModelORM:
        """Set deleted_at on the model and flush the change."""
        from datetime import UTC, datetime

        model.deleted_at = datetime.now(UTC)
        await self.session.flush()
        await self.session.refresh(model)
        return model

    async def publish(self, model: ModelORM) -> ModelORM:
        """Transition a draft model to published status and flush."""
        model.status = "published"
        await self.session.flush()
        await self.session.refresh(model)
        return model

    async def list_latest_versions_by_author(
        self,
        author_id: str,
        limit: int = 20,
    ) -> list[tuple[ModelORM, ModelVersionORM]]:
        """Return (model, latest_version) pairs for an author, newest first.

        Uses a lateral subquery to fetch only the highest version per model.
        """
        # Subquery: max version_number per model
        latest_vn = (
            select(func.max(ModelVersionORM.version_number))
            .where(ModelVersionORM.model_id == ModelORM.id)
            .correlate(ModelORM)
            .scalar_subquery()
        )
        stmt = (
            select(ModelORM, ModelVersionORM)
            .join(
                ModelVersionORM,
                (ModelVersionORM.model_id == ModelORM.id)
                & (ModelVersionORM.version_number == latest_vn),
            )
            .where(ModelORM.author_id == author_id)
            .order_by(ModelVersionORM.published_at.desc())
            .limit(limit)
        )
        rows = await self.session.execute(stmt)
        return [(model, version) for model, version in rows.all()]

    async def list_builds_by_actor(
        self,
        actor_id: str,
        limit: int = 20,
    ) -> list[BuildORM]:
        """Return BuildORM rows for an actor, most recent first."""
        result = await self.session.execute(
            select(BuildORM)
            .where(BuildORM.builder_id == actor_id)
            .order_by(BuildORM.created_at.desc())
            .limit(limit)
        )
        return list(result.scalars().all())

    async def get_build_by_id(self, build_id: str) -> BuildORM | None:
        """Return a single BuildORM by its AP activity URI."""
        result = await self.session.execute(select(BuildORM).where(BuildORM.id == build_id))
        return result.scalar_one_or_none()

    async def get_builds_for_version(self, model_version_id: str) -> list[BuildORM]:
        """Return BuildORM rows for a model version, most recent first."""
        result = await self.session.execute(
            select(BuildORM)
            .where(BuildORM.model_version_id == model_version_id)
            .order_by(BuildORM.created_at.desc())
            .limit(20)
        )
        return list(result.scalars().all())

    async def list_pins_by_actor(
        self,
        actor_id: str,
        limit: int = 1000,
    ) -> list[PinORM]:
        """Return PinORM rows for an actor, most recent first."""
        result = await self.session.execute(
            select(PinORM)
            .where(PinORM.actor_id == actor_id)
            .order_by(PinORM.created_at.desc())
            .limit(limit)
        )
        return list(result.scalars().all())

    async def list_drafts_by_author(self, author_id: str) -> list[ModelORM]:
        """Return all draft models for an actor, newest first."""
        result = await self.session.execute(
            select(ModelORM)
            .where(
                ModelORM.author_id == author_id,
                ModelORM.status == "draft",
                ModelORM.deleted_at.is_(None),
            )
            .order_by(ModelORM.created_at.desc())
        )
        return list(result.scalars().all())

    async def get_lineage_parent_with_details(
        self, derived_from_url: str
    ) -> tuple[ModelVersionORM, ModelORM, ActorORM] | None:
        """Get parent version + model + actor for lineage display."""
        result = await self.session.execute(
            select(ModelVersionORM, ModelORM, ActorORM)
            .join(ModelORM, ModelVersionORM.model_id == ModelORM.id)
            .join(ActorORM, ModelORM.author_id == ActorORM.id)
            .where(ModelVersionORM.id == derived_from_url)
            .limit(1)
        )
        row = result.first()
        return (row[0], row[1], row[2]) if row else None

    async def get_lineage_parent(self, derived_from_url: str) -> ModelVersionORM | None:
        """Get the parent model version by its AP URI."""
        result = await self.session.execute(
            select(ModelVersionORM)
            .where(ModelVersionORM.id == derived_from_url)
            .limit(1)
        )
        return result.scalar_one_or_none()

    async def get_lineage_children(
        self, model_id: str, limit: int = 50
    ) -> list[tuple[ModelVersionORM, ModelORM, ActorORM]]:
        """Get direct child model versions (remixes) of a model."""
        result = await self.session.execute(
            select(ModelVersionORM, ModelORM, ActorORM)
            .join(ModelORM, ModelVersionORM.model_id == ModelORM.id)
            .join(ActorORM, ModelORM.author_id == ActorORM.id)
            .where(ModelVersionORM.derived_from_url.contains(model_id))
            .limit(limit)
        )
        return [(row[0], row[1], row[2]) for row in result.all()]

    async def get_latest_version_ids_batch(
        self, model_ids: list[str]
    ) -> dict[str, str]:
        """Return { model_id: latest_version_id } for a batch of model IDs."""
        if not model_ids:
            return {}
        result = await self.session.execute(
            select(ModelVersionORM.model_id, func.max(ModelVersionORM.id).label("vid"))
            .where(ModelVersionORM.model_id.in_(model_ids))
            .group_by(ModelVersionORM.model_id)
        )
        return {row.model_id: row.vid for row in result}

    async def get_thumbnail_cids_batch(
        self, version_ids: list[str]
    ) -> dict[str, str | None]:
        """Return { version_id: thumbnail_cid } for a batch of version IDs."""
        if not version_ids:
            return {}
        result = await self.session.execute(
            select(ModelVersionORM.id, ModelVersionORM.thumbnail_cid).where(
                ModelVersionORM.id.in_(version_ids)
            )
        )
        return {row.id: row.thumbnail_cid for row in result}

    async def get_counts_batch(
        self, model_ids: list[str]
    ) -> dict[str, dict[str, int]]:
        """Return build_count and pin_count for a batch of model IDs.

        Returns: { model_id: { "build_count": N, "pin_count": M } }
        """
        if not model_ids:
            return {}
        # build counts
        build_result = await self.session.execute(
            select(ModelVersionORM.model_id, func.count(BuildORM.id).label("cnt"))
            .join(BuildORM, BuildORM.model_version_id == ModelVersionORM.id)
            .where(ModelVersionORM.model_id.in_(model_ids))
            .group_by(ModelVersionORM.model_id)
        )
        # pin counts
        pin_result = await self.session.execute(
            select(ModelVersionORM.model_id, func.count(PinORM.id).label("cnt"))
            .join(PinORM, PinORM.model_version_id == ModelVersionORM.id)
            .where(ModelVersionORM.model_id.in_(model_ids))
            .group_by(ModelVersionORM.model_id)
        )
        counts: dict[str, dict[str, int]] = {
            mid: {"build_count": 0, "pin_count": 0} for mid in model_ids
        }
        for row in build_result:
            counts[row.model_id]["build_count"] = row.cnt
        for row in pin_result:
            counts[row.model_id]["pin_count"] = row.cnt
        return counts

    async def count_local_published_versions(self) -> int:
        """Return the count of published model versions authored by local actors."""
        result = await self.session.execute(
            select(func.count())
            .select_from(ModelVersionORM)
            .join(ModelORM, ModelVersionORM.model_id == ModelORM.id)
            .join(ActorORM, ModelORM.author_id == ActorORM.id)
            .where(ActorORM.is_local.is_(True), ModelORM.deleted_at.is_(None))  # noqa: E712
        )
        return result.scalar_one()
