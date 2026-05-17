"""ActorFederationService — build AP/REST representations and fetch remote actors."""

from collections.abc import Callable
from typing import Protocol
from urllib.parse import urlparse

from built.domain.actors.entities import Actor, ActorId
from built.domain.actors.ports import ActorRepositoryPort, _ActorLike
from built.interface.schemas.actors import PersonAP, PersonREST, PublicKey
from built.interface.schemas.base import AP_CONTEXT


class _HttpResponse(Protocol):
    def raise_for_status(self) -> None: ...  # pragma: no cover — unreachable: Protocol stub

    def json(self) -> object: ...  # pragma: no cover — unreachable: Protocol stub


class _HttpClient(Protocol):
    async def get(
        self, url: str, *, headers: dict[str, str]
    ) -> _HttpResponse: ...  # pragma: no cover — unreachable: Protocol stub


class _SettingsProtocol(Protocol):
    @property
    def instance_domain(self) -> str: ...  # pragma: no cover — unreachable: Protocol stub


def _orm_to_domain(orm: _ActorLike) -> Actor:
    """Map an actor ORM row to a domain Actor entity."""
    return Actor(
        id=ActorId(orm.id),
        username=orm.username,
        display_name=orm.display_name,
        domain=orm.domain,
        bio=orm.bio,
        inbox_url=orm.inbox_url,
        outbox_url=orm.outbox_url,
        followers_url=orm.followers_url,
        following_url=orm.following_url,
        public_key_pem=orm.public_key_pem,
        private_key_pem=orm.private_key_pem,
        is_local=orm.is_local,
        password_hash=orm.password_hash,
        avatar_url=orm.avatar_url,
        created_at=orm.created_at,
        updated_at=orm.updated_at,
    )


class ActorFederationService:
    def __init__(
        self,
        actor_repo: ActorRepositoryPort,
        http_client: _HttpClient,
        settings: _SettingsProtocol,
        actor_factory: Callable[..., _ActorLike] | None = None,
    ) -> None:
        self._repo = actor_repo
        self._http = http_client
        self._settings = settings
        self._actor_factory = actor_factory

    async def fetch_remote_actor(self, actor_url: str) -> Actor:
        """Fetch and cache a remote actor. Raises ValueError if unreachable or invalid."""
        existing = await self._repo.get_by_id(actor_url)
        if existing is not None:
            return _orm_to_domain(existing)

        try:
            response = await self._http.get(
                actor_url,
                headers={"Accept": "application/activity+json"},
            )
            response.raise_for_status()
            data = response.json()
        except Exception as exc:
            raise ValueError(f"could not fetch remote actor at {actor_url}") from exc

        try:
            assert isinstance(data, dict)
            username = data["preferredUsername"]
            domain = urlparse(actor_url).hostname or ""
            public_key_obj = data.get("publicKey", {})
            assert isinstance(public_key_obj, dict)
            public_key_pem = public_key_obj.get("publicKeyPem", "")

            if self._actor_factory is None:
                raise ValueError("actor_factory not configured — cannot persist remote actor")

            orm_actor = self._actor_factory(
                id=actor_url,
                username=username,
                domain=domain,
                display_name=data.get("name", username),
                bio=data.get("summary"),
                inbox_url=data["inbox"],
                outbox_url=data.get("outbox", ""),
                followers_url=data.get("followers", ""),
                following_url=data.get("following", ""),
                public_key_pem=public_key_pem,
                private_key_pem=None,
                is_local=False,
                password_hash=None,
                avatar_url=None,
            )
            created = await self._repo.create(orm_actor)
            return _orm_to_domain(created)
        except (KeyError, TypeError, AssertionError) as exc:
            raise ValueError(f"remote actor document at {actor_url} is malformed") from exc

    async def build_person_ap(self, actor: Actor) -> PersonAP:
        """Build the AP JSON-LD representation of an actor."""
        actor_url = actor.id
        # public_key_id convention from 04-api-design.md §5.
        public_key_id = f"{actor_url}#main-key"
        return PersonAP(
            **{
                "@context": AP_CONTEXT,
                "id": actor_url,
                "url": actor_url,
                "name": actor.display_name,
                "preferredUsername": actor.username,
                "summary": actor.bio,
                "icon": None,
                "inbox": actor.inbox_url,
                "outbox": actor.outbox_url,
                "followers": actor.followers_url,
                "following": actor.following_url,
                "publicKey": PublicKey(
                    id=public_key_id,
                    owner=actor_url,
                    publicKeyPem=actor.public_key_pem,
                ).model_dump(by_alias=True),
                "published": actor.created_at,
            }
        )

    async def build_person_rest(self, actor: Actor) -> PersonREST:
        """Build the REST JSON representation of an actor."""
        return PersonREST(
            id=actor.id,
            username=actor.username,
            display_name=actor.display_name,
            bio=actor.bio,
            avatar_url=actor.avatar_url,
            # model_count and follow counts require additional queries; default to 0.
            # Phase 3 will wire up proper aggregate counts.
            model_count=0,
            follower_count=0,
            following_count=0,
            joined_at=actor.created_at,
        )
