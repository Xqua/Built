"""Unit tests for domain entity modules.

Covers ActivityType, Activity, Model, ModelVersion, and the create_local_actor factory.
No I/O required — all pure Python.
"""

from datetime import UTC, datetime

import pytest
from pydantic import ValidationError

from built.domain.activities.entities import Activity, ActivityType
from built.domain.actors.entities import ActorId, create_local_actor
from built.domain.models.entities import Model, ModelId, ModelVersion, VersionId

# ---------------------------------------------------------------------------
# ActivityType
# ---------------------------------------------------------------------------


class TestActivityType:
    def test_all_variants_are_string_enums(self) -> None:
        """Every ActivityType value must be a plain string for JSON serialisation."""
        for member in ActivityType:
            assert isinstance(member.value, str)

    @pytest.mark.parametrize(
        "variant",
        [
            "Create",
            "Update",
            "Delete",
            "Follow",
            "Accept",
            "Reject",
            "Like",
            "Announce",
            "Built",
            "Pin",
            "Mirror",
            "Remix",
        ],
    )
    def test_variant_round_trips_via_string(self, variant: str) -> None:
        """ActivityType(value) must return the same string value."""
        at = ActivityType(variant)
        assert at.value == variant
        assert str(at) == variant


# ---------------------------------------------------------------------------
# Activity entity
# ---------------------------------------------------------------------------


class TestActivity:
    def _make(self, activity_type: ActivityType = ActivityType.Create) -> Activity:
        return Activity(
            id="https://built.test/activities/1",
            type=activity_type,
            actor_url="https://built.test/users/alice",
            object_url="https://built.test/users/alice/bracket",
            raw={"type": activity_type.value, "id": "https://built.test/activities/1"},
            received_at=datetime(2026, 5, 17, 12, 0, 0, tzinfo=UTC),
        )

    def test_activity_is_frozen(self) -> None:
        """Activity is immutable — direct attribute assignment must raise."""
        activity = self._make()
        with pytest.raises((ValidationError, TypeError)):
            activity.id = "tampered"  # type: ignore[misc]

    def test_activity_stores_all_fields(self) -> None:
        activity = self._make(ActivityType.Follow)
        assert activity.type == ActivityType.Follow
        assert activity.actor_url == "https://built.test/users/alice"
        assert activity.object_url == "https://built.test/users/alice/bracket"

    def test_raw_preserves_dict(self) -> None:
        raw = {"type": "Create", "extra": {"nested": 1}}
        activity = Activity(
            id="https://built.test/activities/99",
            type=ActivityType.Create,
            actor_url="https://built.test/users/bob",
            object_url="https://built.test/users/bob/thing",
            raw=raw,
            received_at=datetime(2026, 5, 17, tzinfo=UTC),
        )
        assert activity.raw == raw


# ---------------------------------------------------------------------------
# Model entity
# ---------------------------------------------------------------------------


class TestModelEntity:
    def _make(self) -> Model:
        return Model(
            id=ModelId("https://built.test/users/alice/bracket"),
            slug="bracket",
            author_id=ActorId("https://built.test/users/alice"),
            title="Bracket",
            description="A parametric bracket",
            format="FCStd",
            license="CC-BY-4.0",
            created_at=datetime(2026, 5, 17, tzinfo=UTC),
        )

    def test_model_is_frozen(self) -> None:
        m = self._make()
        with pytest.raises((ValidationError, TypeError)):
            m.slug = "tampered"  # type: ignore[misc]

    def test_model_fields_are_correct(self) -> None:
        m = self._make()
        assert m.slug == "bracket"
        assert m.format == "FCStd"
        assert m.license == "CC-BY-4.0"


# ---------------------------------------------------------------------------
# ModelVersion entity
# ---------------------------------------------------------------------------


class TestModelVersionEntity:
    def _make(self, *, derived_from_url: str | None = None) -> ModelVersion:
        return ModelVersion(
            id=VersionId("https://built.test/users/alice/bracket/v/1"),
            model_id=ModelId("https://built.test/users/alice/bracket"),
            version_number=1,
            ipfs_cid="bafytest",
            content_hash="sha256:abc",
            file_size=1024,
            build_count=0,
            pin_count=0,
            published_at=datetime(2026, 5, 17, tzinfo=UTC),
            derived_from_url=derived_from_url,
        )

    def test_version_is_frozen(self) -> None:
        v = self._make()
        with pytest.raises((ValidationError, TypeError)):
            v.version_number = 99  # type: ignore[misc]

    def test_derived_from_url_defaults_to_none(self) -> None:
        v = self._make()
        assert v.derived_from_url is None

    def test_derived_from_url_can_be_set(self) -> None:
        parent_url = "https://remote.example/users/bob/original"
        v = self._make(derived_from_url=parent_url)
        assert v.derived_from_url == parent_url

    def test_build_and_pin_counts_default_to_zero(self) -> None:
        v = self._make()
        assert v.build_count == 0
        assert v.pin_count == 0


# ---------------------------------------------------------------------------
# create_local_actor factory
# ---------------------------------------------------------------------------


class TestCreateLocalActor:
    def test_urls_follow_canonical_pattern(self) -> None:
        now = datetime(2026, 5, 17, tzinfo=UTC)
        actor = create_local_actor(
            username="leo",
            display_name="Leo",
            instance_domain="built.test",
            password_hash="$2b$12$fakehash",
            public_key_pem="-----BEGIN PUBLIC KEY-----\nfake\n-----END PUBLIC KEY-----",
            private_key_pem="-----BEGIN PRIVATE KEY-----\nfake\n-----END PRIVATE KEY-----",
            now=now,
        )
        base = "https://built.test/users/leo"
        assert actor.id == base
        assert actor.inbox_url == f"{base}/inbox"
        assert actor.outbox_url == f"{base}/outbox"
        assert actor.followers_url == f"{base}/followers"
        assert actor.following_url == f"{base}/following"

    def test_actor_is_local(self) -> None:
        now = datetime(2026, 5, 17, tzinfo=UTC)
        actor = create_local_actor(
            username="alice",
            display_name="Alice",
            instance_domain="built.test",
            password_hash="hash",
            public_key_pem="pub",
            private_key_pem="priv",
            now=now,
        )
        assert actor.is_local is True

    def test_actor_timestamps_set(self) -> None:
        now = datetime(2026, 5, 17, tzinfo=UTC)
        actor = create_local_actor(
            username="bob",
            display_name="Bob",
            instance_domain="built.test",
            password_hash="hash",
            public_key_pem="pub",
            private_key_pem="priv",
            now=now,
        )
        assert actor.created_at == now
        assert actor.updated_at == now
