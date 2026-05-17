"""Dependency factories for actor-related application services."""

from typing import Annotated

import httpx
from fastapi import Depends, Request

from built.application.actors.auth import AuthService
from built.application.actors.federation import ActorFederationService
from built.application.actors.signup import ActorSignupService
from built.application.actors.webfinger import WebFingerService
from built.infrastructure.config import Settings
from built.infrastructure.db.models import ActorORM
from built.infrastructure.federation.signatures import generate_rsa_keypair
from built.interface.dependencies.config import settings as _settings
from built.interface.dependencies.db import ActorRepoDep


def get_settings() -> Settings:
    return _settings


SettingsDep = Annotated[Settings, Depends(get_settings)]


def get_http_client(request: Request) -> httpx.AsyncClient:
    """Return the shared AsyncClient stored on app.state during lifespan startup."""
    client: httpx.AsyncClient = request.app.state.http_client
    return client


HttpClientDep = Annotated[httpx.AsyncClient, Depends(get_http_client)]


def get_signup_service(
    repo: ActorRepoDep,
    cfg: SettingsDep,
) -> ActorSignupService:
    return ActorSignupService(
        actor_repo=repo,  # type: ignore[arg-type]
        settings=cfg,
        keypair_generator=generate_rsa_keypair,
        actor_factory=ActorORM,
    )


def get_auth_service(
    repo: ActorRepoDep,
    cfg: SettingsDep,
) -> AuthService:
    return AuthService(actor_repo=repo, settings=cfg)  # type: ignore[arg-type]


def get_webfinger_service(
    repo: ActorRepoDep,
    cfg: SettingsDep,
) -> WebFingerService:
    return WebFingerService(actor_repo=repo, settings=cfg)  # type: ignore[arg-type]


def get_actor_federation_service(
    repo: ActorRepoDep,
    http_client: HttpClientDep,
    cfg: SettingsDep,
) -> ActorFederationService:
    return ActorFederationService(
        actor_repo=repo,  # type: ignore[arg-type]
        http_client=http_client,  # type: ignore[arg-type]
        settings=cfg,
        actor_factory=ActorORM,
    )


SignupServiceDep = Annotated[ActorSignupService, Depends(get_signup_service)]
AuthServiceDep = Annotated[AuthService, Depends(get_auth_service)]
WebFingerServiceDep = Annotated[WebFingerService, Depends(get_webfinger_service)]
FederationServiceDep = Annotated[ActorFederationService, Depends(get_actor_federation_service)]
