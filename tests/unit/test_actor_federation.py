"""Unit tests for ActorFederationService.

All external I/O is mocked — no network, no database.
"""

from datetime import UTC, datetime
from unittest.mock import AsyncMock, MagicMock

import pytest

from built.application.actors.federation import ActorFederationService
from built.domain.actors.entities import ActorId
from built.infrastructure.db.models import ActorORM

# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _now() -> datetime:
    return datetime(2026, 5, 17, 12, 0, 0, tzinfo=UTC)


def _make_actor_orm(
    *,
    username: str = "alice",
    domain: str = "built.test",
    is_local: bool = True,
    bio: str | None = None,
    avatar_url: str | None = None,
) -> ActorORM:
    actor_id = f"https://{domain}/users/{username}"
    now = _now()
    return ActorORM(
        id=actor_id,
        username=username,
        domain=domain,
        display_name=username.capitalize(),
        bio=bio,
        inbox_url=f"{actor_id}/inbox",
        outbox_url=f"{actor_id}/outbox",
        followers_url=f"{actor_id}/followers",
        following_url=f"{actor_id}/following",
        public_key_pem="-----BEGIN PUBLIC KEY-----\nfake\n-----END PUBLIC KEY-----",
        private_key_pem="-----BEGIN PRIVATE KEY-----\nfake\n-----END PRIVATE KEY-----"
        if is_local
        else None,
        is_local=is_local,
        password_hash=None,
        avatar_url=avatar_url,
        created_at=now,
        updated_at=now,
    )


def _make_settings(domain: str = "built.test") -> MagicMock:
    cfg = MagicMock()
    cfg.instance_domain = domain
    return cfg


def _make_http_response(data: dict[str, object], status_code: int = 200) -> MagicMock:
    resp = MagicMock()
    resp.raise_for_status = MagicMock()
    resp.json.return_value = data
    return resp


def _make_service(
    *,
    repo: AsyncMock | None = None,
    http_client: AsyncMock | None = None,
    actor_factory: object = None,
    domain: str = "built.test",
) -> ActorFederationService:
    if repo is None:
        repo = AsyncMock()
    if http_client is None:
        http_client = AsyncMock()
    return ActorFederationService(
        actor_repo=repo,
        http_client=http_client,
        settings=_make_settings(domain),
        actor_factory=actor_factory or ActorORM,
    )


# ---------------------------------------------------------------------------
# fetch_remote_actor — cached path
# ---------------------------------------------------------------------------


class TestFetchRemoteActorCached:
    @pytest.mark.asyncio
    async def test_returns_cached_actor_without_http_call(self) -> None:
        """If the actor is already in the local store, no HTTP request is made."""
        cached_orm = _make_actor_orm(username="bob", domain="remote.test", is_local=False)

        repo = AsyncMock()
        repo.get_by_id.return_value = cached_orm
        http_client = AsyncMock()

        svc = _make_service(repo=repo, http_client=http_client)
        actor = await svc.fetch_remote_actor("https://remote.test/users/bob")

        http_client.get.assert_not_called()
        assert actor.username == "bob"
        assert actor.domain == "remote.test"

    @pytest.mark.asyncio
    async def test_cached_actor_is_domain_entity(self) -> None:
        from built.domain.actors.entities import Actor

        cached_orm = _make_actor_orm(username="carol", domain="remote.test", is_local=False)
        repo = AsyncMock()
        repo.get_by_id.return_value = cached_orm

        svc = _make_service(repo=repo)
        actor = await svc.fetch_remote_actor("https://remote.test/users/carol")

        assert isinstance(actor, Actor)


# ---------------------------------------------------------------------------
# fetch_remote_actor — remote fetch path
# ---------------------------------------------------------------------------


class TestFetchRemoteActorRemote:
    @pytest.mark.asyncio
    async def test_fetches_actor_document_and_persists(self) -> None:
        """If not cached, fetch from the remote URL and store in the repository."""
        actor_url = "https://remote.test/users/dave"
        remote_data = {
            "type": "Person",
            "id": actor_url,
            "preferredUsername": "dave",
            "inbox": f"{actor_url}/inbox",
            "outbox": f"{actor_url}/outbox",
            "followers": f"{actor_url}/followers",
            "following": f"{actor_url}/following",
            "publicKey": {
                "publicKeyPem": "-----BEGIN PUBLIC KEY-----\nfake\n-----END PUBLIC KEY-----"
            },
        }
        persisted_orm = _make_actor_orm(username="dave", domain="remote.test", is_local=False)

        repo = AsyncMock()
        repo.get_by_id.return_value = None
        repo.create.return_value = persisted_orm

        http_response = _make_http_response(remote_data)
        http_client = AsyncMock()
        http_client.get.return_value = http_response

        svc = _make_service(repo=repo, http_client=http_client)
        actor = await svc.fetch_remote_actor(actor_url)

        http_client.get.assert_awaited_once()
        repo.create.assert_awaited_once()
        assert actor.username == "dave"

    @pytest.mark.asyncio
    async def test_http_error_raises_value_error(self) -> None:
        """HTTP failure raises ValueError with a descriptive message."""
        repo = AsyncMock()
        repo.get_by_id.return_value = None

        http_client = AsyncMock()
        http_client.get.side_effect = Exception("connection refused")

        svc = _make_service(repo=repo, http_client=http_client)

        with pytest.raises(ValueError, match="could not fetch remote actor"):
            await svc.fetch_remote_actor("https://remote.test/users/nobody")

    @pytest.mark.asyncio
    async def test_malformed_document_raises_value_error(self) -> None:
        """A remote actor document missing required fields raises ValueError."""
        actor_url = "https://remote.test/users/malformed"
        # Missing 'inbox' key — required by the AP spec.
        bad_data = {"type": "Person", "id": actor_url, "preferredUsername": "malformed"}

        repo = AsyncMock()
        repo.get_by_id.return_value = None

        http_response = _make_http_response(bad_data)
        http_client = AsyncMock()
        http_client.get.return_value = http_response

        svc = _make_service(repo=repo, http_client=http_client)

        with pytest.raises(ValueError, match="malformed"):
            await svc.fetch_remote_actor(actor_url)

    @pytest.mark.asyncio
    async def test_no_actor_factory_raises_value_error(self) -> None:
        """If actor_factory is None, fetching a remote actor raises ValueError."""
        actor_url = "https://remote.test/users/frank"
        remote_data = {
            "type": "Person",
            "id": actor_url,
            "preferredUsername": "frank",
            "inbox": f"{actor_url}/inbox",
            "publicKey": {"publicKeyPem": "pub"},
        }

        repo = AsyncMock()
        repo.get_by_id.return_value = None

        http_response = _make_http_response(remote_data)
        http_client = AsyncMock()
        http_client.get.return_value = http_response

        svc = ActorFederationService(
            actor_repo=repo,
            http_client=http_client,
            settings=_make_settings(),
            actor_factory=None,
        )

        with pytest.raises(ValueError, match="actor_factory not configured"):
            await svc.fetch_remote_actor(actor_url)


# ---------------------------------------------------------------------------
# build_person_ap
# ---------------------------------------------------------------------------


class TestBuildPersonAP:
    def _make_actor(self, username: str = "alice") -> object:
        from built.domain.actors.entities import Actor

        now = _now()
        actor_id = f"https://built.test/users/{username}"
        return Actor(
            id=ActorId(actor_id),
            username=username,
            display_name=username.capitalize(),
            domain="built.test",
            bio="A test bio",
            inbox_url=f"{actor_id}/inbox",
            outbox_url=f"{actor_id}/outbox",
            followers_url=f"{actor_id}/followers",
            following_url=f"{actor_id}/following",
            public_key_pem="-----BEGIN PUBLIC KEY-----\nfake\n-----END PUBLIC KEY-----",
            private_key_pem=None,
            is_local=True,
            password_hash=None,
            avatar_url=None,
            created_at=now,
            updated_at=now,
        )

    @pytest.mark.asyncio
    async def test_person_ap_has_context(self) -> None:
        actor = self._make_actor()
        svc = _make_service()
        ap = await svc.build_person_ap(actor)  # type: ignore[arg-type]
        assert ap.context is not None

    @pytest.mark.asyncio
    async def test_person_ap_preferred_username(self) -> None:
        actor = self._make_actor("bob")
        svc = _make_service()
        ap = await svc.build_person_ap(actor)  # type: ignore[arg-type]
        assert ap.preferredUsername == "bob"

    @pytest.mark.asyncio
    async def test_person_ap_public_key_id_has_main_key_suffix(self) -> None:
        actor = self._make_actor("alice")
        svc = _make_service()
        ap = await svc.build_person_ap(actor)  # type: ignore[arg-type]
        assert ap.publicKey.id.endswith("#main-key")  # type: ignore[union-attr]


# ---------------------------------------------------------------------------
# build_person_rest
# ---------------------------------------------------------------------------


class TestBuildPersonREST:
    def _make_actor(self, username: str = "alice") -> object:
        from built.domain.actors.entities import Actor

        now = _now()
        actor_id = f"https://built.test/users/{username}"
        return Actor(
            id=ActorId(actor_id),
            username=username,
            display_name=username.capitalize(),
            domain="built.test",
            bio=None,
            inbox_url=f"{actor_id}/inbox",
            outbox_url=f"{actor_id}/outbox",
            followers_url=f"{actor_id}/followers",
            following_url=f"{actor_id}/following",
            public_key_pem="pub",
            private_key_pem=None,
            is_local=True,
            password_hash=None,
            avatar_url=None,
            created_at=now,
            updated_at=now,
        )

    @pytest.mark.asyncio
    async def test_build_person_rest_returns_correct_username(self) -> None:
        actor = self._make_actor("charlie")
        svc = _make_service()
        rest = await svc.build_person_rest(actor)  # type: ignore[arg-type]
        assert rest.username == "charlie"

    @pytest.mark.asyncio
    async def test_build_person_rest_counts_default_to_zero(self) -> None:
        actor = self._make_actor()
        svc = _make_service()
        rest = await svc.build_person_rest(actor)  # type: ignore[arg-type]
        assert rest.model_count == 0
        assert rest.follower_count == 0
        assert rest.following_count == 0
