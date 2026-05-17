from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from loguru import logger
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


@asynccontextmanager
async def async_lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    # Startup: infrastructure clients and background tasks are wired here in later rounds.
    logger.info("Built starting up", instance_domain=settings.instance_domain)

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
    # correlation ID before ContentNegotiationMiddleware logs anything.
    app.add_middleware(ContentNegotiationMiddleware)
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

    return app
