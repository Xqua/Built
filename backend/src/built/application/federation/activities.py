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
    base_url: str,
    photo_cid: str | None = None,
    material: str | None = None,
    machine: str | None = None,
    notes: str | None = None,
) -> str:
    """Build a Built activity. Returns JSON string.

    The inner Note object includes Mastodon-compat fallback fields (FED-3):
    - content: HTML string so Mastodon renders the post body.
    - attachment: HTTPS gateway URL for the photo (never ipfs://).
    - tag: #built hashtag for discoverability.
    - inReplyTo: model URI so Mastodon renders this as a reply.
    """
    base_content = (
        f"<p>{notes}</p>" if notes is not None else f"<p>I built this: {model_url}</p>"
    )

    # FED-3 sub-check 2: HTTPS attachment when a photo is present — ipfs:// is forbidden.
    attachment: list[dict[str, str]] = []
    if photo_cid is not None:
        attachment = [
            {
                "type": "Image",
                "mediaType": "image/jpeg",
                "url": f"{base_url}/ipfs/{photo_cid}",
            }
        ]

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
        # FED-3: inReplyTo so Mastodon renders Built as a reply to the model post.
        "inReplyTo": model_url,
        # FED-3 sub-check 1: content fallback for Mastodon.
        "content": base_content,
        # FED-3 sub-check 2: HTTPS attachment (empty list when no photo).
        "attachment": attachment,
        # FED-3 sub-check 3: #built hashtag for discoverability.
        "tag": [
            {
                "type": "Hashtag",
                "name": "#built",
                "href": f"{base_url}/tags/built",
            }
        ],
        "to": ["https://www.w3.org/ns/activitystreams#Public"],
        "cc": [builder_followers_url],
    }
    if material is not None:
        activity["material"] = material
    if machine is not None:
        activity["machine"] = machine
    return json.dumps(activity)


def build_like_activity(
    actor_id: str,
    actor_followers_url: str,
    object_uri: str,
    activity_id: str,
) -> str:
    """Build a Like activity (used for Pin federation).

    Spec §8: Pin activities MUST be federated as AP Like activities so Mastodon
    renders them as favourites on the target object.
    """
    activity: dict[str, object] = {
        "@context": "https://www.w3.org/ns/activitystreams",
        "type": "Like",
        "id": activity_id,
        "actor": actor_id,
        "to": ["https://www.w3.org/ns/activitystreams#Public"],
        "cc": [actor_followers_url],
        "object": object_uri,
    }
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


def build_update_person_activity(
    actor_url: str,
    actor_name: str | None,
    actor_summary: str,
    actor_inbox: str,
    actor_outbox: str,
    actor_followers: str,
    actor_following: str,
    actor_public_key_pem: str,
    key_id: str,
    instance_domain: str,
) -> str:
    """Build an Update(Person) AP activity JSON string for profile updates."""
    import time  # noqa: PLC0415

    activity: dict[str, object] = {
        "@context": [
            "https://www.w3.org/ns/activitystreams",
            f"https://{instance_domain}/ns/v1",
        ],
        "type": "Update",
        "id": f"{actor_url}#update-{int(time.time())}",
        "actor": actor_url,
        "to": ["https://www.w3.org/ns/activitystreams#Public"],
        "object": {
            "type": "Person",
            "id": actor_url,
            "url": actor_url,
            "name": actor_name,
            "summary": actor_summary,
            "preferredUsername": actor_url.rstrip("/").split("/")[-1],
            "inbox": actor_inbox,
            "outbox": actor_outbox,
            "followers": actor_followers,
            "following": actor_following,
            "publicKey": {
                "id": key_id,
                "owner": actor_url,
                "publicKeyPem": actor_public_key_pem,
            },
        },
    }
    return json.dumps(activity)


def build_delete_person_activity(actor_url: str) -> str:
    """Build a Delete(Person) AP activity JSON string for account deletion."""
    activity: dict[str, object] = {
        "@context": "https://www.w3.org/ns/activitystreams",
        "type": "Delete",
        "id": f"{actor_url}#delete",
        "actor": actor_url,
        "to": ["https://www.w3.org/ns/activitystreams#Public"],
        "object": {"type": "Tombstone", "id": actor_url},
    }
    return json.dumps(activity)
