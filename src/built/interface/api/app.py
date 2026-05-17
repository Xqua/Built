from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from loguru import logger
from sqlalchemy import text
from starlette.exceptions import HTTPException

from built.interface.api.activities import router as activities_router
from built.interface.api.actors import router as actors_router
from built.interface.api.auth import router as auth_router
from built.interface.api.errors import (
    generic_exception_handler,
    http_exception_handler,
    validation_exception_handler,
)
from built.interface.api.health import router as health_router
from built.interface.api.ipfs import router as ipfs_router
from built.interface.api.models import router as models_router
from built.interface.api.objects import router as objects_router
from built.interface.api.search import router as search_router
from built.interface.api.wellknown import nodeinfo_router
from built.interface.api.wellknown import router as wellknown_router
from built.interface.dependencies.config import settings
from built.interface.middleware.content_negotiation import ContentNegotiationMiddleware
from built.interface.middleware.correlation import CorrelationMiddleware
from built.interface.middleware.logging_mw import RequestLoggingMiddleware


async def _check_db() -> str:
    """Verify database connectivity. Returns 'ok' or 'error'."""
    from built.infrastructure.db.base import AsyncSessionLocal

    if AsyncSessionLocal is None:
        return "error"
    try:
        async with AsyncSessionLocal() as session:
            await session.execute(text("SELECT 1"))
        return "ok"
    except Exception:
        logger.exception("Startup DB health check failed")
        return "error"


async def _check_kubo() -> str:
    """Verify kubo connectivity via GET /api/v0/id. Returns 'ok' or 'error'."""
    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            response = await client.post(f"{settings.kubo_api_url}/api/v0/id")
            response.raise_for_status()
        return "ok"
    except Exception:
        logger.error("Startup kubo health check failed", kubo_url=settings.kubo_api_url)
        return "error"


async def _check_redis() -> str:
    """Verify Redis connectivity via PING. Returns 'ok' or 'error'."""
    try:
        import redis.asyncio as aioredis

        # Redis type is generic only in some versions; cast to avoid type-arg errors.
        client = aioredis.from_url(settings.redis_url)  # type: ignore[no-untyped-call]
        try:
            await client.ping()
        finally:
            await client.aclose()
        return "ok"
    except Exception:
        logger.error("Startup Redis health check failed", redis_url=settings.redis_url)
        return "error"


@asynccontextmanager
async def async_lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    logger.info("Built starting up", instance_domain=settings.instance_domain)

    # Initialise the DB engine from settings so the session factory is available.
    from built.infrastructure.config import settings as infra_settings
    from built.infrastructure.db.base import create_engine_from_settings

    create_engine_from_settings(infra_settings)

    # Startup health checks — log errors but don't crash; /health/detailed reports state.
    db_status = await _check_db()
    kubo_status = await _check_kubo()
    redis_status = await _check_redis()

    if db_status != "ok":
        logger.error("Database unreachable at startup")
    if kubo_status != "ok":
        logger.error("Kubo unreachable at startup")
    if redis_status != "ok":
        logger.error("Redis unreachable at startup")

    logger.info(
        "Startup health checks complete",
        db=db_status,
        kubo=kubo_status,
        redis=redis_status,
    )

    yield

    # Shutdown: cancel background tasks and close clients here in later rounds.
    logger.info("Built shutting down")


def create_app() -> FastAPI:
    app = FastAPI(
        title="Built",
        version="0.1.0",
        description="A federated commons for parametric design",
        lifespan=async_lifespan,
        openapi_url="/openapi.json",
        # Docs UI is served unconditionally here; restrict to debug=True in a later
        # hardening pass once the API surface is stable.
        docs_url="/docs" if settings.debug else None,
    )

    # Middleware order in Starlette is LIFO: the last .add_middleware() call wraps
    # the outermost layer, so CorrelationMiddleware runs first, binding the
    # correlation ID before RequestLoggingMiddleware or ContentNegotiationMiddleware
    # processes the request.
    app.add_middleware(ContentNegotiationMiddleware)
    app.add_middleware(RequestLoggingMiddleware)
    app.add_middleware(CorrelationMiddleware)

    # Global RFC 7807 exception handlers — registered on the app, not individual routers.
    app.add_exception_handler(RequestValidationError, validation_exception_handler)  # type: ignore[arg-type]
    app.add_exception_handler(HTTPException, http_exception_handler)  # type: ignore[arg-type]
    app.add_exception_handler(Exception, generic_exception_handler)

    app.include_router(health_router)

    # Actor routes must be registered before model routes to ensure that
    # /users/{username} is matched before /users/{username}/{model_slug}.
    # FastAPI evaluates routes in registration order for ambiguous path patterns.
    app.include_router(actors_router)
    app.include_router(models_router)

    app.include_router(activities_router)
    app.include_router(objects_router)

    # Well-known endpoints are exempt from content negotiation (see middleware).
    app.include_router(wellknown_router)
    app.include_router(nodeinfo_router)

    app.include_router(ipfs_router)
    app.include_router(search_router)
    app.include_router(auth_router)

    # Detailed health endpoint — reports each dependency status independently.
    @app.get(
        "/health/detailed",
        response_model=None,
        status_code=200,
        summary="Detailed dependency health",
        tags=["health"],
    )
    async def health_detailed() -> JSONResponse:
        """Returns per-dependency health status for each backing service."""
        db_status = await _check_db()
        kubo_status = await _check_kubo()
        redis_status = await _check_redis()
        overall_ok = db_status == "ok" and kubo_status == "ok" and redis_status == "ok"
        return JSONResponse(
            content={"db": db_status, "kubo": kubo_status, "redis": redis_status},
            status_code=200 if overall_ok else 503,
        )

    return app
