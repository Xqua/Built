from collections.abc import AsyncGenerator
from typing import TYPE_CHECKING

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase

if TYPE_CHECKING:
    from built.infrastructure.config import Settings


class Base(DeclarativeBase):
    pass


# Module-level engine and session factory; initialised lazily by create_engine_from_settings().
_engine: AsyncEngine | None = None
AsyncSessionLocal: async_sessionmaker[AsyncSession] | None = None


def create_engine_from_settings(settings: "Settings") -> AsyncEngine:
    """Create an async engine from application settings and wire the session factory."""
    global _engine, AsyncSessionLocal  # noqa: PLW0603

    _engine = create_async_engine(
        settings.database_url,
        pool_pre_ping=True,
    )
    AsyncSessionLocal = async_sessionmaker(
        bind=_engine,
        autocommit=False,
        autoflush=False,
        expire_on_commit=False,
    )
    return _engine


async def init_db(engine: AsyncEngine) -> None:
    """Create all tables — used in tests; production deployments use Alembic."""
    async with engine.begin() as conn:
        # Import models so Base.metadata is populated before create_all.
        import built.infrastructure.db.models  # noqa: F401

        await conn.run_sync(Base.metadata.create_all)


async def get_session() -> AsyncGenerator[AsyncSession, None]:
    """Yield an AsyncSession; caller is responsible for commit/rollback."""
    if AsyncSessionLocal is None:
        raise RuntimeError(
            "Database engine has not been initialised — call create_engine_from_settings() first"
        )
    async with AsyncSessionLocal() as session:
        yield session
