import base64
import re
from datetime import datetime

from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from built.infrastructure.db.models import (
    ActorORM,
    BuildORM,
    CollectionModelORM,
    CollectionORM,
    ModelORM,
    ModelVersionORM,
    PinORM,
    TagORM,
)


class CollectionRepository:
    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    def _encode_cursor(self, ts: datetime, row_id: str) -> str:
        raw = f"{ts.isoformat()}|{row_id}"
        return base64.urlsafe_b64encode(raw.encode()).decode()

    def _decode_cursor(self, cursor: str) -> tuple[datetime, str]:
        raw = base64.urlsafe_b64decode(cursor.encode()).decode()
        ts_str, row_id = raw.split("|", 1)
        return datetime.fromisoformat(ts_str), row_id

    async def search(
        self,
        query: str | None,
        limit: int,
        cursor: str | None,
    ) -> tuple[list[tuple[CollectionORM, ActorORM, int]], int]:
        """Search collections by name + description, return (collection, owner, model_count) triples."""
        model_count_sub = (
            select(func.count())
            .select_from(CollectionModelORM)
            .where(CollectionModelORM.collection_id == CollectionORM.id)
            .correlate(CollectionORM)
            .scalar_subquery()
        )
        stmt = (
            select(CollectionORM, ActorORM, model_count_sub.label("model_count"))
            .join(ActorORM, ActorORM.id == CollectionORM.owner_id)
        )
        count_stmt = select(func.count()).select_from(CollectionORM)

        if query:
            try:
                bind = self._session.sync_session.get_bind()  # type: ignore[attr-defined, unused-ignore]
                dialect_name: str = bind.dialect.name
            except Exception:
                dialect_name = ""

            if dialect_name == "postgresql":
                tsvec = func.to_tsvector("english", CollectionORM.name + " " + CollectionORM.description)
                _words = [re.sub(r"[^a-zA-Z0-9]", "", w) for w in query.split() if w.strip()]
                _words = [w for w in _words if w]
                if _words:
                    tsquery = func.to_tsquery("english", " & ".join(f"{w}:*" for w in _words))
                else:
                    tsquery = func.plainto_tsquery("english", query)
                text_filter = or_(
                    tsvec.op("@@")(tsquery),
                    func.word_similarity(query, CollectionORM.name) > 0.25,
                )
            else:
                like_term = f"%{query}%"
                text_filter = (
                    CollectionORM.name.ilike(like_term) | CollectionORM.description.ilike(like_term)
                )
            stmt = stmt.where(text_filter)
            count_stmt = count_stmt.where(text_filter)

        stmt = stmt.order_by(CollectionORM.created_at.desc(), CollectionORM.id)

        if cursor is not None:
            after_ts, after_id = self._decode_cursor(cursor)
            stmt = stmt.where(
                (CollectionORM.created_at < after_ts)
                | ((CollectionORM.created_at == after_ts) & (CollectionORM.id > after_id))
            )

        stmt = stmt.limit(limit)
        rows = await self._session.execute(stmt)
        total_result = await self._session.execute(count_stmt)
        return [(c, a, int(cnt)) for c, a, cnt in rows.all()], int(total_result.scalar_one())

    async def get_by_owner_slug(self, owner_id: str, slug: str) -> CollectionORM | None:
        result = await self._session.execute(
            select(CollectionORM).where(
                CollectionORM.owner_id == owner_id,
                CollectionORM.slug == slug,
            )
        )
        return result.scalar_one_or_none()

    async def list_by_owner(self, owner_id: str) -> list[CollectionORM]:
        result = await self._session.execute(
            select(CollectionORM)
            .where(CollectionORM.owner_id == owner_id)
            .order_by(CollectionORM.created_at.asc())
        )
        return list(result.scalars().all())

    async def get_by_id(self, collection_id: str) -> CollectionORM | None:
        result = await self._session.execute(
            select(CollectionORM).where(CollectionORM.id == collection_id)
        )
        return result.scalar_one_or_none()

    async def create(
        self,
        *,
        id: str,
        owner_id: str,
        slug: str,
        name: str,
        description: str,
        summary: str = "",
        icon_cid: str | None = None,
    ) -> CollectionORM:
        collection = CollectionORM(
            id=id,
            owner_id=owner_id,
            slug=slug,
            name=name,
            description=description,
            summary=summary,
            icon_cid=icon_cid,
        )
        self._session.add(collection)
        await self._session.flush()
        await self._session.refresh(collection)
        return collection

    async def list_models_with_details(
        self, collection_id: str
    ) -> list[tuple[CollectionModelORM, ModelORM, ActorORM]]:
        """Return (entry, model, author) triples ordered by position then added_at."""
        result = await self._session.execute(
            select(CollectionModelORM, ModelORM, ActorORM)
            .join(ModelORM, ModelORM.id == CollectionModelORM.model_id)
            .join(ActorORM, ActorORM.id == ModelORM.author_id)
            .where(
                CollectionModelORM.collection_id == collection_id,
                ModelORM.deleted_at.is_(None),
            )
            .order_by(CollectionModelORM.position.asc(), CollectionModelORM.added_at.asc())
        )
        return [(entry, model, actor) for entry, model, actor in result.all()]

    async def get_latest_version(self, model_id: str) -> ModelVersionORM | None:
        result = await self._session.execute(
            select(ModelVersionORM)
            .where(ModelVersionORM.model_id == model_id)
            .order_by(ModelVersionORM.version_number.desc())
            .limit(1)
        )
        return result.scalar_one_or_none()

    async def get_tags(self, model_id: str) -> list[str]:
        result = await self._session.execute(
            select(TagORM.name).where(TagORM.model_id == model_id)
        )
        return [row for (row,) in result.all()]

    async def get_build_count(self, model_version_id: str) -> int:
        result = await self._session.execute(
            select(func.count()).select_from(BuildORM).where(
                BuildORM.model_version_id == model_version_id
            )
        )
        return int(result.scalar_one())

    async def get_pin_count(self, model_version_id: str) -> int:
        result = await self._session.execute(
            select(func.count()).select_from(PinORM).where(
                PinORM.model_version_id == model_version_id
            )
        )
        return int(result.scalar_one())

    async def add_model(
        self,
        *,
        collection_id: str,
        model_id: str,
        position: int,
        curator_note: str | None,
    ) -> CollectionModelORM:
        entry = CollectionModelORM(
            collection_id=collection_id,
            model_id=model_id,
            position=position,
            curator_note=curator_note,
        )
        self._session.add(entry)
        await self._session.flush()
        await self._session.refresh(entry)
        return entry

    async def remove_model(self, collection_id: str, model_id: str) -> None:
        result = await self._session.execute(
            select(CollectionModelORM).where(
                CollectionModelORM.collection_id == collection_id,
                CollectionModelORM.model_id == model_id,
            )
        )
        entry = result.scalar_one_or_none()
        if entry is not None:
            await self._session.delete(entry)
            await self._session.flush()

    async def get_first_thumbnail_cids(
        self, collection_id: str, limit: int = 4
    ) -> list[str]:
        """Return thumbnail CIDs for the first N models in the collection (by position)."""
        result = await self._session.execute(
            select(ModelVersionORM.thumbnail_cid)
            .join(ModelORM, ModelORM.id == ModelVersionORM.model_id)
            .join(CollectionModelORM, CollectionModelORM.model_id == ModelORM.id)
            .where(
                CollectionModelORM.collection_id == collection_id,
                ModelORM.deleted_at.is_(None),
                ModelVersionORM.thumbnail_cid.isnot(None),
            )
            .order_by(CollectionModelORM.position.asc(), CollectionModelORM.added_at.asc())
            .distinct(CollectionModelORM.position)
            .limit(limit)
        )
        return [cid for (cid,) in result.all() if cid]

    async def count_models(self, collection_id: str) -> int:
        result = await self._session.execute(
            select(func.count()).select_from(CollectionModelORM).where(
                CollectionModelORM.collection_id == collection_id
            )
        )
        return int(result.scalar_one())
