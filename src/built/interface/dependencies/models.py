from typing import Annotated

from fastapi import Depends, Request

from built.application.models.interactions import ModelInteractionService
from built.application.models.publish import ModelPublishService
from built.application.models.remix import RemixService
from built.infrastructure.ipfs.client import KuboClient
from built.interface.dependencies.config import settings
from built.interface.dependencies.db import ModelRepoDep


def get_kubo_client(request: Request) -> KuboClient:
    kubo: KuboClient = request.app.state.kubo_client
    return kubo


KuboClientDep = Annotated[KuboClient, Depends(get_kubo_client)]


def get_model_publish_service(
    repo: ModelRepoDep,
    kubo: KuboClientDep,
) -> ModelPublishService:
    return ModelPublishService(model_repo=repo, ipfs=kubo, settings=settings)


def get_model_interaction_service(
    repo: ModelRepoDep,
    kubo: KuboClientDep,
) -> ModelInteractionService:
    return ModelInteractionService(model_repo=repo, ipfs=kubo, settings=settings)


def get_remix_service(
    repo: ModelRepoDep,
    publish_service: Annotated[ModelPublishService, Depends(get_model_publish_service)],
) -> RemixService:
    return RemixService(model_repo=repo, publish_service=publish_service)


ModelPublishServiceDep = Annotated[ModelPublishService, Depends(get_model_publish_service)]
ModelInteractionServiceDep = Annotated[
    ModelInteractionService, Depends(get_model_interaction_service)
]
RemixServiceDep = Annotated[RemixService, Depends(get_remix_service)]
