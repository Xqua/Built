from collections.abc import AsyncGenerator

from sqlalchemy.ext.asyncio import AsyncSession

from built.infrastructure.db.base import get_session


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI dependency — yields an AsyncSession; the interface layer calls commit()."""
    async for session in get_session():
        yield session
