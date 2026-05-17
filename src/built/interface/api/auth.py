import secrets

from fastapi import APIRouter

from built.interface.dependencies.config import settings
from built.interface.schemas.actors import (
    ActorLoginRequest,
    ActorSignupRequest,
    AuthTokenResponse,
)

router = APIRouter(prefix="/auth", tags=["auth"])


def _base_url() -> str:
    return settings.base_url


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
async def signup(body: ActorSignupRequest) -> AuthTokenResponse:
    base = _base_url()
    # Stub: always succeeds and returns a mock token.
    return AuthTokenResponse(
        access_token=secrets.token_urlsafe(32),
        token_type="bearer",
        actor_id=f"{base}/users/{body.username}",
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
async def login(body: ActorLoginRequest) -> AuthTokenResponse:
    base = _base_url()
    # Stub: always succeeds and returns a mock token.
    return AuthTokenResponse(
        access_token=secrets.token_urlsafe(32),
        token_type="bearer",
        actor_id=f"{base}/users/{body.username}",
    )
