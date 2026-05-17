"""Activity builders — pure functions that construct AP JSON strings.

These functions operate on plain Python types only (no ORM, no I/O) so they
can live in the application layer without violating the layer dependency rule.
Callers extract the relevant fields from ORM objects before calling these.
"""

import json


def build_create_activity(
    actor_id: str,
    actor_followers_url: str,
    model_version_ap: dict[str, object],
    instance_domain: str,
    activity_id: str,
) -> str:
    """Build a Create activity wrapping a Model object. Returns JSON string."""
    activity: dict[str, object] = {
        "@context": [
            "https://www.w3.org/ns/activitystreams",
            f"https://{instance_domain}/ns/v1",
        ],
        "type": "Create",
        "id": activity_id,
        "actor": actor_id,
        "published": model_version_ap.get("published"),
        "to": ["https://www.w3.org/ns/activitystreams#Public"],
        "cc": [actor_followers_url],
        "object": model_version_ap,
    }
    return json.dumps(activity)


def build_built_activity(
    builder_id: str,
    builder_followers_url: str,
    model_url: str,
    activity_id: str,
    instance_domain: str,
    photo_cid: str | None = None,
    material: str | None = None,
    machine: str | None = None,
    notes: str | None = None,
) -> str:
    """Build a Built activity. Returns JSON string."""
    activity: dict[str, object] = {
        "@context": [
            "https://www.w3.org/ns/activitystreams",
            f"https://{instance_domain}/ns/v1",
        ],
        # FED-3: type must be a list with base type + custom type for AP vocab compat.
        "type": ["Object", "Built"],
        "id": activity_id,
        "actor": builder_id,
        "object": model_url,
        # FED-3: inReplyTo for Mastodon compatibility (treat Built as reply to model).
        "inReplyTo": model_url,
        # FED-3 sub-check 1: content fallback for Mastodon.
        "content": f"<p>Built: {model_url}</p>",
        # FED-3 sub-check 2: attachment (empty; photo goes in photo field).
        "attachment": [],
        # FED-3 sub-check 3: tag.
        "tag": [],
        "to": ["https://www.w3.org/ns/activitystreams#Public"],
        "cc": [builder_followers_url],
    }
    if photo_cid is not None:
        activity["photo"] = f"ipfs://{photo_cid}"
    if material is not None:
        activity["material"] = material
    if machine is not None:
        activity["machine"] = machine
    if notes is not None:
        # Override the default content with the user-provided notes.
        activity["content"] = notes
    return json.dumps(activity)


def build_follow_activity(
    follower_id: str,
    following_url: str,
    activity_id: str,
) -> str:
    """Build a Follow activity. Returns JSON string."""
    activity: dict[str, object] = {
        "@context": "https://www.w3.org/ns/activitystreams",
        "type": "Follow",
        "id": activity_id,
        "actor": follower_id,
        "object": following_url,
    }
    return json.dumps(activity)


def build_accept_activity(
    actor_id: str,
    follow_activity: dict[str, object],
    activity_id: str,
) -> str:
    """Build an Accept{Follow} activity. Returns JSON string."""
    activity: dict[str, object] = {
        "@context": "https://www.w3.org/ns/activitystreams",
        "type": "Accept",
        "id": activity_id,
        "actor": actor_id,
        "object": follow_activity,
    }
    return json.dumps(activity)
