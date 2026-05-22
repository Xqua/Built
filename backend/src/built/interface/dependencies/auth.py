"""JWT authentication dependency for FastAPI routes."""

from typing import Annotated

from fastapi import Depends, Header, HTTPException

from built.application.actors.auth import AuthService
from built.interface.dependencies.actors import get_auth_service


async def get_current_actor_id(
    authorization: Annotated[str | None, Header()] = None,
    auth_service: Annotated[AuthService, Depends(get_auth_service)] = ...,  # type: ignore[assignment]
) -> str:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing or invalid Authorization header")
    token = authorization.removeprefix("Bearer ")
    try:
        return await auth_service.verify_token(token)
    except ValueError as e:
        raise HTTPException(status_code=401, detail=str(e)) from e


async def get_optional_actor_id(
    authorization: Annotated[str | None, Header()] = None,
    auth_service: Annotated[AuthService, Depends(get_auth_service)] = ...,  # type: ignore[assignment]
) -> str | None:
    """Return the authenticated actor ID when a valid Bearer token is present, else None."""
    if not authorization or not authorization.startswith("Bearer "):
        return None
    token = authorization.removeprefix("Bearer ")
    try:
        return await auth_service.verify_token(token)
    except ValueError:
        # Invalid token treated as unauthenticated — public endpoint should not error.
        return None


CurrentActorDep = Annotated[str, Depends(get_current_actor_id)]
OptionalActorDep = Annotated[str | None, Depends(get_optional_actor_id)]
