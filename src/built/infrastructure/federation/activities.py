"""Activity builders — pure functions that construct AP JSON strings.

Each function returns a JSON-encoded string ready for delivery.  No I/O.
"""

import json

from built.infrastructure.db.models import ActorORM, BuildORM


def build_create_activity(
    actor_orm: ActorORM,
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
        "actor": actor_orm.id,
        "published": model_version_ap.get("published"),
        "to": ["https://www.w3.org/ns/activitystreams#Public"],
        "cc": [actor_orm.followers_url],
        "object": model_version_ap,
    }
    return json.dumps(activity)


def build_built_activity(
    builder_orm: ActorORM,
    model_url: str,
    build_orm: BuildORM,
    instance_domain: str,
) -> str:
    """Build a Built activity. Returns JSON string."""
    activity: dict[str, object] = {
        "@context": [
            "https://www.w3.org/ns/activitystreams",
            f"https://{instance_domain}/ns/v1",
        ],
        "type": "Built",
        "id": build_orm.id,
        "actor": builder_orm.id,
        "object": model_url,
        "to": ["https://www.w3.org/ns/activitystreams#Public"],
        "cc": [builder_orm.followers_url],
    }
    if build_orm.photo_cid is not None:
        activity["photo"] = f"ipfs://{build_orm.photo_cid}"
    if build_orm.material is not None:
        activity["material"] = build_orm.material
    if build_orm.machine is not None:
        activity["machine"] = build_orm.machine
    if build_orm.notes is not None:
        activity["content"] = build_orm.notes
    return json.dumps(activity)


def build_follow_activity(
    follower_orm: ActorORM,
    following_url: str,
    activity_id: str,
) -> str:
    """Build a Follow activity. Returns JSON string."""
    activity: dict[str, object] = {
        "@context": "https://www.w3.org/ns/activitystreams",
        "type": "Follow",
        "id": activity_id,
        "actor": follower_orm.id,
        "object": following_url,
    }
    return json.dumps(activity)


def build_accept_activity(
    actor_orm: ActorORM,
    follow_activity: dict[str, object],
    activity_id: str,
) -> str:
    """Build an Accept{Follow} activity. Returns JSON string."""
    activity: dict[str, object] = {
        "@context": "https://www.w3.org/ns/activitystreams",
        "type": "Accept",
        "id": activity_id,
        "actor": actor_orm.id,
        "object": follow_activity,
    }
    return json.dumps(activity)
