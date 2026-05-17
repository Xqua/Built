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


CurrentActorDep = Annotated[str, Depends(get_current_actor_id)]
