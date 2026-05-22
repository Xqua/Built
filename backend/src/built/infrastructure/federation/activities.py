"""Activity builders — pure functions that construct AP JSON strings.

Each function returns a JSON-encoded string ready for delivery.  No I/O.
"""

import json
import time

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
        # FED-3: type must be a list with base type + custom type for AP vocab compat.
        "type": ["Object", "Built"],
        "id": build_orm.id,
        "actor": builder_orm.id,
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
        "cc": [builder_orm.followers_url],
    }
    if build_orm.photo_cid is not None:
        activity["photo"] = f"ipfs://{build_orm.photo_cid}"
    if build_orm.material is not None:
        activity["material"] = build_orm.material
    if build_orm.machine is not None:
        activity["machine"] = build_orm.machine
    if build_orm.notes is not None:
        # Override the default content with the user-provided notes.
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


def build_update_person_activity(
    actor_orm: ActorORM,
    instance_domain: str,
) -> str:
    """Build an Update(Person) activity for broadcasting profile changes. Returns JSON string."""
    actor_url = actor_orm.id
    person_ap: dict[str, object] = {
        "@context": [
            "https://www.w3.org/ns/activitystreams",
            f"https://{instance_domain}/ns/v1",
        ],
        "type": "Person",
        "id": actor_url,
        "url": actor_url,
        "name": actor_orm.display_name,
        "preferredUsername": actor_orm.username,
        "summary": actor_orm.bio or "",
        "inbox": actor_orm.inbox_url,
        "outbox": actor_orm.outbox_url,
        "followers": actor_orm.followers_url,
        "following": actor_orm.following_url,
        "publicKey": {
            "id": f"{actor_url}#main-key",
            "owner": actor_url,
            "publicKeyPem": actor_orm.public_key_pem,
        },
    }
    activity: dict[str, object] = {
        "@context": [
            "https://www.w3.org/ns/activitystreams",
            f"https://{instance_domain}/ns/v1",
        ],
        "type": "Update",
        "id": f"{actor_url}#update-{int(time.time())}",
        "actor": actor_url,
        "to": ["https://www.w3.org/ns/activitystreams#Public"],
        "object": person_ap,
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


def build_delete_person_activity(actor_url: str) -> str:
    """Build a Delete(Person) Tombstone activity for account deletion. Returns JSON string."""
    activity: dict[str, object] = {
        "@context": "https://www.w3.org/ns/activitystreams",
        "type": "Delete",
        "id": f"{actor_url}#delete",
        "actor": actor_url,
        "to": ["https://www.w3.org/ns/activitystreams#Public"],
        "object": {"type": "Tombstone", "id": actor_url},
    }
    return json.dumps(activity)
