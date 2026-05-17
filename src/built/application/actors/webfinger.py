"""WebFingerService — resolve acct: URIs to local actors."""

from typing import Protocol

from built.domain.actors.ports import ActorRepositoryPort
from built.interface.schemas.webfinger import WebFingerLink, WebFingerResponse


class _SettingsProtocol(Protocol):
    @property
    def instance_domain(self) -> str: ...  # pragma: no cover — unreachable: Protocol stub


class WebFingerService:
    def __init__(self, actor_repo: ActorRepositoryPort, settings: _SettingsProtocol) -> None:
        self._repo = actor_repo
        self._settings = settings

    async def resolve(self, resource: str) -> WebFingerResponse:
        """Parse an acct: URI, look up the local actor, and build the WebFinger JRD.

        Raises ValueError if the resource is not an acct: URI, not for this instance,
        or refers to a username that does not exist locally.
        """
        if not resource.startswith("acct:"):
            raise ValueError("resource must be an acct: URI")

        acct = resource[len("acct:") :]
        if "@" not in acct:
            raise ValueError("acct URI must be in the form username@domain")

        username, domain = acct.split("@", 1)

        if domain != self._settings.instance_domain:
            raise ValueError(f"domain '{domain}' is not served by this instance")

        actor = await self._repo.get_local_by_username(username)
        if actor is None:
            raise ValueError(f"actor '{username}' not found")

        actor_url = actor.id
        return WebFingerResponse(
            subject=resource,
            aliases=[actor_url],
            links=[
                WebFingerLink(
                    rel="self",
                    type="application/activity+json",
                    href=actor_url,
                ),
                WebFingerLink(
                    rel="http://webfinger.net/rel/profile-page",
                    type="text/html",
                    href=actor_url,
                ),
            ],
        )
