import base64
from datetime import datetime

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from built.infrastructure.db.models import (
    BuildORM,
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
        format: str | None,
        license: str | None,
        limit: int,
        cursor: str | None,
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
                tsquery = func.plainto_tsquery("english", query)
                tsvec = func.to_tsvector("english", ModelORM.title + " " + ModelORM.description)
                base_filter = tsvec.op("@@")(tsquery)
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

        if format is not None:
            stmt = stmt.where(ModelORM.format == format)
            count_stmt = count_stmt.where(ModelORM.format == format)
        if license is not None:
            stmt = stmt.where(ModelORM.license == license)
            count_stmt = count_stmt.where(ModelORM.license == license)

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
