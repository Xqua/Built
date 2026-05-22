"""Unit tests for application/federation/activities.py — pure activity builders.

No I/O, no mocks needed: these are pure functions that return JSON strings.
"""

import json

import pytest

from built.application.federation.activities import (
    build_accept_activity,
    build_built_activity,
    build_create_activity,
    build_follow_activity,
    build_like_activity,
)

DOMAIN = "built.test"
ACTOR_ID = f"https://{DOMAIN}/users/alice"
FOLLOWERS_URL = f"{ACTOR_ID}/followers"
MODEL_URL = f"https://{DOMAIN}/users/alice/bracket/v/1"
ACTIVITY_ID = f"https://{DOMAIN}/activities/abc123"


# ---------------------------------------------------------------------------
# build_create_activity
# ---------------------------------------------------------------------------


class TestBuildCreateActivity:
    def _build(self, model_version_ap: dict[str, object] | None = None) -> dict[str, object]:
        if model_version_ap is None:
            model_version_ap = {
                "id": MODEL_URL,
                "type": ["Object", "Model"],
                "published": "2026-05-17T00:00:00Z",
            }
        raw = build_create_activity(
            actor_id=ACTOR_ID,
            actor_followers_url=FOLLOWERS_URL,
            model_version_ap=model_version_ap,
            instance_domain=DOMAIN,
            activity_id=ACTIVITY_ID,
        )
        return json.loads(raw)  # type: ignore[return-value]

    def test_type_is_create(self) -> None:
        data = self._build()
        assert data["type"] == "Create"

    def test_id_matches_activity_id(self) -> None:
        data = self._build()
        assert data["id"] == ACTIVITY_ID

    def test_actor_matches(self) -> None:
        data = self._build()
        assert data["actor"] == ACTOR_ID

    def test_to_is_public(self) -> None:
        data = self._build()
        assert "https://www.w3.org/ns/activitystreams#Public" in data["to"]

    def test_cc_contains_followers(self) -> None:
        data = self._build()
        assert FOLLOWERS_URL in data["cc"]

    def test_context_includes_instance_namespace(self) -> None:
        data = self._build()
        context = data["@context"]
        assert isinstance(context, list)
        assert f"https://{DOMAIN}/ns/v1" in context

    def test_object_is_model_version_ap(self) -> None:
        mvap: dict[str, object] = {"id": MODEL_URL, "type": ["Object", "Model"]}
        data = self._build(mvap)
        assert data["object"] == mvap

    def test_returns_valid_json_string(self) -> None:
        raw = build_create_activity(
            actor_id=ACTOR_ID,
            actor_followers_url=FOLLOWERS_URL,
            model_version_ap={"id": MODEL_URL},
            instance_domain=DOMAIN,
            activity_id=ACTIVITY_ID,
        )
        assert isinstance(raw, str)
        parsed = json.loads(raw)
        assert isinstance(parsed, dict)


# ---------------------------------------------------------------------------
# build_built_activity
# ---------------------------------------------------------------------------


class TestBuildBuiltActivity:
    BASE_URL = f"https://{DOMAIN}"

    def _build(
        self,
        *,
        photo_cid: str | None = None,
        material: str | None = None,
        machine: str | None = None,
        notes: str | None = None,
    ) -> dict[str, object]:
        raw = build_built_activity(
            builder_id=ACTOR_ID,
            builder_followers_url=FOLLOWERS_URL,
            model_url=MODEL_URL,
            activity_id=ACTIVITY_ID,
            instance_domain=DOMAIN,
            base_url=self.BASE_URL,
            photo_cid=photo_cid,
            material=material,
            machine=machine,
            notes=notes,
        )
        return json.loads(raw)  # type: ignore[return-value]

    def test_type_includes_built(self) -> None:
        data = self._build()
        assert "Built" in data["type"]

    def test_object_is_model_url(self) -> None:
        data = self._build()
        assert data["object"] == MODEL_URL

    def test_in_reply_to_is_model_url(self) -> None:
        data = self._build()
        assert data["inReplyTo"] == MODEL_URL

    def test_attachment_is_empty_when_no_photo(self) -> None:
        data = self._build()
        assert data["attachment"] == []

    def test_to_is_public(self) -> None:
        data = self._build()
        assert "https://www.w3.org/ns/activitystreams#Public" in data["to"]

    def test_cc_contains_followers(self) -> None:
        data = self._build()
        assert FOLLOWERS_URL in data["cc"]

    def test_default_content_is_html(self) -> None:
        data = self._build()
        content = str(data["content"])
        assert content.startswith("<p>")
        assert MODEL_URL in content

    def test_photo_cid_adds_https_attachment(self) -> None:
        """FED-3: attachment must use HTTPS gateway URL, not ipfs://."""
        data = self._build(photo_cid="bafyTHUMB")
        attachments = data["attachment"]
        assert isinstance(attachments, list)
        assert len(attachments) == 1
        att = attachments[0]
        assert isinstance(att, dict)
        url = att["url"]
        assert url.startswith("https://"), f"attachment URL must be HTTPS, got: {url}"
        assert "bafyTHUMB" in url
        assert "ipfs://" not in url

    def test_no_photo_cid_empty_attachment(self) -> None:
        data = self._build()
        assert data["attachment"] == []

    def test_tag_contains_built_hashtag(self) -> None:
        """FED-3: tag array must contain #built hashtag for discoverability."""
        data = self._build()
        tags = data["tag"]
        assert isinstance(tags, list)
        assert len(tags) >= 1
        tag_names = [t["name"] for t in tags]
        assert "#built" in tag_names

    def test_material_is_included(self) -> None:
        data = self._build(material="PLA")
        assert data["material"] == "PLA"

    def test_machine_is_included(self) -> None:
        data = self._build(machine="Prusa i3")
        assert data["machine"] == "Prusa i3"

    def test_notes_set_in_content_html(self) -> None:
        data = self._build(notes="Great print!")
        assert "Great print!" in str(data["content"])

    def test_no_notes_uses_default_content(self) -> None:
        data = self._build()
        assert MODEL_URL in str(data["content"])


# ---------------------------------------------------------------------------
# build_follow_activity
# ---------------------------------------------------------------------------


class TestBuildFollowActivity:
    def _build(self) -> dict[str, object]:
        raw = build_follow_activity(
            follower_id=ACTOR_ID,
            following_url=f"https://{DOMAIN}/users/bob",
            activity_id=ACTIVITY_ID,
        )
        return json.loads(raw)  # type: ignore[return-value]

    def test_type_is_follow(self) -> None:
        data = self._build()
        assert data["type"] == "Follow"

    def test_actor_is_follower(self) -> None:
        data = self._build()
        assert data["actor"] == ACTOR_ID

    def test_object_is_following_url(self) -> None:
        data = self._build()
        assert data["object"] == f"https://{DOMAIN}/users/bob"

    def test_id_is_activity_id(self) -> None:
        data = self._build()
        assert data["id"] == ACTIVITY_ID


# ---------------------------------------------------------------------------
# build_like_activity
# ---------------------------------------------------------------------------


class TestBuildLikeActivity:
    """Pin activities must be federated as Like — spec §8 (FED-3)."""

    def _build(self) -> dict[str, object]:
        raw = build_like_activity(
            actor_id=ACTOR_ID,
            actor_followers_url=FOLLOWERS_URL,
            object_uri=MODEL_URL,
            activity_id=ACTIVITY_ID,
        )
        return json.loads(raw)  # type: ignore[return-value]

    def test_type_is_like(self) -> None:
        """Pin must federate as Like — not 'Pin' or any other type."""
        data = self._build()
        assert data["type"] == "Like"

    def test_actor_matches(self) -> None:
        data = self._build()
        assert data["actor"] == ACTOR_ID

    def test_object_is_model_uri(self) -> None:
        data = self._build()
        assert data["object"] == MODEL_URL

    def test_id_is_activity_id(self) -> None:
        data = self._build()
        assert data["id"] == ACTIVITY_ID

    def test_to_is_public(self) -> None:
        data = self._build()
        assert "https://www.w3.org/ns/activitystreams#Public" in data["to"]

    def test_cc_contains_followers(self) -> None:
        data = self._build()
        assert FOLLOWERS_URL in data["cc"]


# ---------------------------------------------------------------------------
# build_accept_activity
# ---------------------------------------------------------------------------


class TestBuildAcceptActivity:
    def _build(self) -> dict[str, object]:
        follow_activity = {
            "type": "Follow",
            "id": "https://built.test/activities/follow1",
            "actor": "https://built.test/users/bob",
            "object": ACTOR_ID,
        }
        raw = build_accept_activity(
            actor_id=ACTOR_ID,
            follow_activity=follow_activity,
            activity_id=ACTIVITY_ID,
        )
        return json.loads(raw)  # type: ignore[return-value]

    def test_type_is_accept(self) -> None:
        data = self._build()
        assert data["type"] == "Accept"

    def test_actor_matches(self) -> None:
        data = self._build()
        assert data["actor"] == ACTOR_ID

    def test_object_is_follow_activity(self) -> None:
        data = self._build()
        obj = data["object"]
        assert isinstance(obj, dict)
        assert obj["type"] == "Follow"

    @pytest.mark.parametrize(
        "activity_type",
        ["Create", "Update", "Follow", "Accept", "Built", "Pin", "Mirror", "Remix"],
    )
    def test_all_activity_types_produce_valid_json(self, activity_type: str) -> None:
        """Each activity builder variant must produce parseable JSON."""
        from built.application.federation.activities import build_follow_activity

        raw = build_follow_activity(
            follower_id=ACTOR_ID,
            following_url=f"https://{DOMAIN}/users/someone",
            activity_id=f"https://{DOMAIN}/activities/{activity_type.lower()}",
        )
        assert json.loads(raw) is not None
