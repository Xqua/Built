"""Auth endpoints — signup, login, and onboarding."""


from fastapi import APIRouter, HTTPException
from loguru import logger
from pydantic import BaseModel

from built.infrastructure.federation.activities import (
    build_follow_activity,
    build_update_person_activity,
)
from built.interface.dependencies.actors import AuthServiceDep, SettingsDep, SignupServiceDep
from built.interface.dependencies.auth import CurrentActorDep
from built.interface.dependencies.db import ActorRepoDep, DatabaseDep
from built.interface.dependencies.federation import FederationSendDep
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


# ---------------------------------------------------------------------------
# Onboarding — POST /auth/onboarding
# ---------------------------------------------------------------------------


class OnboardingRequest(BaseModel):
    """Onboarding wizard completion payload."""

    intent: str
    """One of 'design' | 'build' | 'watch'."""
    display_name: str
    bio: str | None = None
    follow_actor_urls: list[str] = []
    """AP actor URIs to follow immediately after onboarding."""


@router.post(
    "/onboarding",
    response_model=dict[str, str],
    status_code=200,
    summary="Complete actor onboarding",
    description=(
        "Set the actor's intent, update display_name and bio, then enqueue Follow activities "
        "for each URL in follow_actor_urls. Emits an Update(Person) AP activity. "
        "All writes happen in a single DB transaction. Federation failures are logged and "
        "do not abort the response. Session authentication required."
    ),
    tags=["auth"],
    responses={
        200: {"description": "{'status': 'ok'}"},
        401: {
            "description": "Missing or invalid Authorization header",
            "content": {"application/problem+json": {}},
        },
        404: {
            "description": "Authenticated actor not found in database",
            "content": {"application/problem+json": {}},
        },
    },
)
async def complete_onboarding(
    body: OnboardingRequest,
    actor_repo: ActorRepoDep,
    db: DatabaseDep,
    current_actor: CurrentActorDep,
    federation: FederationSendDep,
    settings: SettingsDep,
) -> dict[str, str]:
    actor_orm = await actor_repo.get_by_id(current_actor)
    if actor_orm is None:
        raise HTTPException(status_code=404, detail="Authenticated actor not found")

    # Update profile fields and intent in one transaction.
    updated = await actor_repo.update_profile(
        actor_id=actor_orm.id,
        display_name=body.display_name,
        bio=body.bio,
    )
    if updated is None:
        raise HTTPException(status_code=404, detail="Actor not found after profile update")

    await actor_repo.update_intent(actor_orm.id, body.intent)
    await db.commit()

    # Emit Update(Person) — best-effort.
    try:
        activity_json = build_update_person_activity(updated, settings.instance_domain)
        await federation.deliver_to_followers(
            session=db,
            activity_json=activity_json,
            actor_orm=updated,
        )
        await db.commit()
    except Exception:
        logger.exception(
            "Failed to deliver Update(Person) during onboarding — profile was saved",
            actor_id=actor_orm.id,
        )

    # Enqueue Follow activities for each requested URL — best-effort.
    import time  # noqa: PLC0415

    for target_url in body.follow_actor_urls:
        try:
            ts = int(time.time())
            activity_id = f"{actor_orm.id}/activities/follow-{ts}"
            follow_json = build_follow_activity(
                follower_orm=updated,
                following_url=target_url,
                activity_id=activity_id,
            )
            target_inbox = f"{target_url.rstrip('/')}/inbox"
            await federation.deliver_to_inbox(
                session=db,
                activity_json=follow_json,
                target_inbox=target_inbox,
                actor_orm=updated,
            )
            await db.commit()
        except Exception:
            logger.exception(
                "Failed to enqueue Follow during onboarding",
                target=target_url,
                actor_id=actor_orm.id,
            )

    return {"status": "ok"}
