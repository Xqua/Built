"""Auth endpoints — signup and login."""

from fastapi import APIRouter, HTTPException

from built.interface.dependencies.actors import AuthServiceDep, SignupServiceDep
from built.interface.dependencies.db import DatabaseDep
from built.interface.schemas.actors import (
    ActorLoginRequest,
    ActorSignupRequest,
    AuthTokenResponse,
)

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post(
    "/signup",
    response_model=AuthTokenResponse,
    status_code=201,
    summary="Create a new account",
    description=(
        "Create a new local actor account. "
        "Body: username, display_name, password (min 12 chars), and optional email. "
        "Returns a bearer token and the new actor's URI. "
        "This is a REST-only endpoint — it does not participate in AP content negotiation "
        "and always returns application/json."
    ),
    tags=["auth"],
    responses={
        201: {"description": "Account created, token returned"},
        409: {
            "description": "Username already taken",
            "content": {"application/problem+json": {}},
        },
        422: {
            "description": "Validation error (username format, password too short, etc.)",
            "content": {"application/problem+json": {}},
        },
    },
)
async def signup(
    body: ActorSignupRequest,
    signup_svc: SignupServiceDep,
    auth_svc: AuthServiceDep,
    db: DatabaseDep,
) -> AuthTokenResponse:
    try:
        actor = await signup_svc.signup(
            username=body.username,
            display_name=body.display_name,
            password=body.password,
        )
    except ValueError as exc:
        msg = str(exc)
        if "already taken" in msg:
            raise HTTPException(status_code=409, detail=msg) from exc
        raise HTTPException(status_code=422, detail=msg) from exc

    await db.commit()

    token = await auth_svc.login(body.username, body.password)
    return AuthTokenResponse(
        access_token=token,
        token_type="bearer",
        actor_id=actor.id,
    )


@router.post(
    "/login",
    response_model=AuthTokenResponse,
    status_code=200,
    summary="Authenticate an existing account",
    description=(
        "Authenticate with username and password. "
        "Returns a bearer token for use in the Authorization header on subsequent requests. "
        "This is a REST-only endpoint — it does not participate in AP content negotiation."
    ),
    tags=["auth"],
    responses={
        200: {"description": "Authentication successful, token returned"},
        401: {
            "description": "Invalid credentials",
            "content": {"application/problem+json": {}},
        },
        422: {
            "description": "Validation error in request body",
            "content": {"application/problem+json": {}},
        },
    },
)
async def login(
    body: ActorLoginRequest,
    auth_svc: AuthServiceDep,
) -> AuthTokenResponse:
    try:
        token = await auth_svc.login(body.username, body.password)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail="invalid username or password") from exc

    from built.infrastructure.config import settings as _infra_settings

    actor_id = f"{_infra_settings.base_url}/users/{body.username}"

    return AuthTokenResponse(
        access_token=token,
        token_type="bearer",
        actor_id=actor_id,
    )
