"""Incoming ActivityPub activity processor.

Handles idempotency, HTTP Signature verification, and dispatching to
per-type activity handlers. See playbook §4 (inbox idempotency) and §5
(HTTP Signatures) for the rules enforced here.
"""

import json
import re
from datetime import UTC, datetime
from urllib.parse import urlparse

import httpx
from loguru import logger
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from built.infrastructure.db.models import (
    ActorORM,
    AnnounceORM,
    BuildORM,
    CollectionModelORM,
    CollectionORM,
    FollowORM,
    InboxItemORM,
    LikeORM,
    MirrorORM,
    ModelORM,
    ModelVersionORM,
    PinORM,
)
from built.infrastructure.db.repositories.actors import ActorRepository
from built.infrastructure.db.repositories.comments import CommentRepository
from built.infrastructure.db.repositories.inbox import InboxRepository
from built.infrastructure.db.repositories.models import ModelRepository
from built.infrastructure.db.repositories.moderation import ModerationRepository
from built.infrastructure.db.repositories.notifications import NotificationRepository
from built.infrastructure.db.repositories.remote_models import RemoteModelRepository
from built.infrastructure.federation.activities import build_accept_activity
from built.infrastructure.federation.delivery import DeliveryQueue
from built.infrastructure.federation.signatures import (
    fetch_public_key,
    validate_date_header,
    verify_request,
)


async def _is_local_actor(session: AsyncSession, actor_id: str) -> bool:
    """Return True if actor_id refers to a local (is_local=True) actor row."""
    result = await session.execute(
        select(ActorORM).where(ActorORM.id == actor_id, ActorORM.is_local.is_(True))
    )
    return result.scalar_one_or_none() is not None


# Activity types we know how to dispatch.
_FOLLOW = "Follow"
_ACCEPT = "Accept"
_UNDO = "Undo"
_CREATE = "Create"
_UPDATE = "Update"
_BUILT = "Built"
_PIN = "Pin"
_MIRROR = "Mirror"
_LIKE = "Like"

# Known CAD file formats — used to detect Model objects by content.
_KNOWN_FORMATS = frozenset({"FCStd", "OpenSCAD", "CadQuery", "Build123d", "KiCad"})

# Timeout for remote actor fetches (seconds).
_ACTOR_FETCH_TIMEOUT = 10.0


def _extract_key_id(headers: dict[str, str]) -> str | None:
    """Pull the keyId value out of the Signature header."""
    lowered = {k.lower(): v for k, v in headers.items()}
    sig_header = lowered.get("signature", "")
    m = re.search(r'keyId="([^"]+)"', sig_header)
    return m.group(1) if m else None


def _is_valid_https_uri(value: str) -> bool:
    """Check that value is a well-formed absolute http(s) URI.

    Accepts both ``https://`` and ``http://`` to support local/debug deployments
    where ``base_url`` is http (debug=true).  In production all URIs will use
    https because ``Settings.base_url`` returns https when debug=False.
    """
    try:
        p = urlparse(value)
        return p.scheme in ("https", "http") and bool(p.netloc)
    except Exception:
        return False


def _extract_version_number(version_uri: str) -> int:
    """Extract the version number from a URI like .../v/{n}.

    Returns 1 if the pattern is not found.
    """
    m = re.search(r"/v/(\d+)(?:/|$)", version_uri)
    return int(m.group(1)) if m else 1


def _extract_model_uri(version_uri: str, url_field: str | None) -> str:
    """Derive the canonical model URI from the version URI or explicit url field.

    Prefers ``url`` field if present and valid.  Otherwise strips the /v/{n}
    suffix from the version URI.
    """
    if url_field and _is_valid_https_uri(url_field):
        return url_field
    # Strip trailing /v/{n}
    stripped = re.sub(r"/v/\d+$", "", version_uri.rstrip("/"))
    return stripped


def _extract_slug(model_uri: str, version_uri: str) -> str:
    """Extract a URL-slug from the model URI or version URI path.

    Priority:
    1. Last path segment of ``model_uri``.
    2. The path segment immediately before ``/v/`` in ``version_uri``.
    3. Last path segment of ``version_uri``.
    """
    parsed = urlparse(model_uri)
    parts = [p for p in parsed.path.rstrip("/").split("/") if p]
    if parts:
        return parts[-1]
    # Fallback: look for segment before /v/ in version URI
    parsed_v = urlparse(version_uri)
    v_parts = [p for p in parsed_v.path.rstrip("/").split("/") if p]
    for i, part in enumerate(v_parts):
        if part == "v" and i > 0:
            return v_parts[i - 1]
    return v_parts[-1] if v_parts else "unknown"


def _parse_published(obj: dict[str, object]) -> datetime | None:
    """Parse the ``published`` field from an AP object into a datetime, or None."""
    raw = obj.get("published")
    if not isinstance(raw, str):
        return None
    try:
        return datetime.fromisoformat(raw.replace("Z", "+00:00"))
    except ValueError:
        return None


def _is_model_object(obj: dict[str, object]) -> bool:
    """Return True if ``obj`` looks like a Built Model AP object.

    Checks:
    - ``type`` is "Model" (possibly in a list)
    - OR ``format`` field is one of the known CAD formats
    """
    obj_type = obj.get("type", "")
    type_names = obj_type if isinstance(obj_type, list) else [obj_type]

    if "Model" in type_names:
        return True

    fmt = str(obj.get("format", ""))
    return fmt in _KNOWN_FORMATS


class InboxProcessor:
    """
    Handles incoming AP activities:
    1. Defederation check (ModerationRepository) — before signature verification
    2. Idempotency check (InboxRepository)
    3. Signature verification (signatures module)
    4. Remote actor upsert (fetch actor doc, upsert ActorORM)
    5. Activity dispatch to the appropriate handler
    6. Error handling per playbook
    """

    def __init__(
        self,
        actor_repo: ActorRepository,
        model_repo: ModelRepository,
        inbox_repo: InboxRepository,
        http_client: httpx.AsyncClient,
        key_cache: dict[str, tuple[str, float]],
        moderation_repo: ModerationRepository | None = None,
        notification_repo: NotificationRepository | None = None,
        comment_repo: CommentRepository | None = None,
        delivery_queue: DeliveryQueue | None = None,
        base_url: str = "",
        forward_depth_limit: int = 5,
    ) -> None:
        self._actor_repo = actor_repo
        self._model_repo = model_repo
        self._inbox_repo = inbox_repo
        self._http_client = http_client
        self._key_cache = key_cache
        self._moderation_repo = moderation_repo
        self._notification_repo = notification_repo
        self._comment_repo = comment_repo
        self._delivery_queue = delivery_queue
        self._base_url = base_url
        self._forward_depth_limit = forward_depth_limit

    async def process(
        self,
        session: AsyncSession,
        method: str,
        path: str,
        headers: dict[str, str],
        body: bytes,
    ) -> tuple[int, str]:
        """
        Process an inbox POST.
        Returns (status_code, message):
          - (200, "already processed") if duplicate
          - (202, "accepted") if newly accepted
          - (401, "signature invalid") if sig fails
          - (422, "malformed") if body cannot be parsed

        Order:
        1. Parse body as JSON
        2. Extract activity_id (the "id" field)
        3. Check idempotency: if already in inbox_items, return (200, "already processed")
        4. Validate Date header (reject if >5 min old)
        5. Fetch sender's public key from their actor URL
        6. Verify HTTP Signature
        7. Store InboxItemORM (processed=False) — flush only, caller commits
        8. Dispatch to activity handler (async, does not block the response)
        9. Return (202, "accepted")
        """
        # Step 0: defederation check — reject before signature verification so
        # we don't spend CPU on a domain we have blocked.
        # We extract the sender domain from the Signature header's keyId field
        # before parsing the body, but body must be parsed first for the actor URI.
        # We do a best-effort domain extraction from the raw headers here.
        if self._moderation_repo is not None:
            lowered_pre = {k.lower(): v for k, v in headers.items()}
            sig_header_pre = lowered_pre.get("signature", "")
            sender_domain: str | None = None
            m_pre = re.search(r'keyId="https?://([^/#"]+)', sig_header_pre)
            if m_pre:
                sender_domain = m_pre.group(1)
            if sender_domain and await self._moderation_repo.is_defederated(sender_domain):
                logger.warning(
                    "Inbox request rejected: sender domain is defederated",
                    domain=sender_domain,
                )
                return (403, "instance defederated")

        # Step 1: parse body.
        try:
            activity: dict[str, object] = json.loads(body)
        except (json.JSONDecodeError, ValueError):
            return (422, "malformed")

        if not isinstance(activity, dict):
            return (422, "malformed")

        # Step 2: extract and validate the activity id.
        activity_id = activity.get("id")
        if not activity_id or not isinstance(activity_id, str):
            return (422, "malformed")
        if not _is_valid_https_uri(activity_id):
            return (422, "malformed")

        activity_type = activity.get("type", "")
        # Normalise type arrays (e.g. ["Activity", "Pin"]) to their custom type.
        if isinstance(activity_type, list):
            # Use the last (most specific) type entry.
            activity_type = activity_type[-1] if activity_type else ""

        actor_id = activity.get("actor", "")
        if not isinstance(actor_id, str):
            actor_id = ""

        # Step 3: idempotency check.
        existing = await self._inbox_repo.get_by_activity_id(activity_id)
        if existing is not None:
            logger.warning(
                "Duplicate activity received — ignoring",
                activity_id=activity_id,
                actor=actor_id,
            )
            return (200, "already processed")

        # Step 4: validate Date header.
        lowered_headers = {k.lower(): v for k, v in headers.items()}
        date_str = lowered_headers.get("date", "")
        if not date_str or not validate_date_header(date_str):
            logger.warning(
                "Inbox request rejected: stale or missing Date header",
                activity_id=activity_id,
                date=date_str,
            )
            return (401, "signature invalid")

        # Step 5: fetch sender's public key.
        key_id = _extract_key_id(headers)
        if not key_id:
            logger.warning(
                "Inbox request rejected: no keyId in Signature header",
                activity_id=activity_id,
            )
            return (401, "signature invalid")

        public_key_pem = await fetch_public_key(key_id, self._http_client, self._key_cache)
        if public_key_pem is None:
            logger.warning(
                "Inbox request rejected: could not fetch public key",
                activity_id=activity_id,
                key_id=key_id,
            )
            return (401, "signature invalid")

        # Step 6: verify HTTP Signature.
        valid = await verify_request(
            method=method,
            path=path,
            headers=headers,
            body=body,
            public_key_pem=public_key_pem,
        )
        if not valid:
            logger.warning(
                "Inbox request rejected: signature verification failed",
                activity_id=activity_id,
                key_id=key_id,
            )
            return (401, "signature invalid")

        # Step 7: store InboxItemORM (processed=False) — gate passed.
        inbox_item = InboxItemORM(
            activity_id=activity_id,
            actor_id=actor_id,
            activity_type=str(activity_type),
            raw_json=body.decode("utf-8", errors="replace"),
            processed=False,
        )
        await self._inbox_repo.create(inbox_item)

        # Step 8: dispatch to activity handler.
        # Errors in dispatch are isolated: they must not prevent us from returning 202.
        # The InboxItemORM row is already flushed; it stays so duplicates are detected.
        raw_body = body.decode("utf-8", errors="replace")
        await self._dispatch(session, activity, raw_activity_json=raw_body)

        return (202, "accepted")

    async def _dispatch(
        self,
        session: AsyncSession,
        activity: dict[str, object],
        raw_activity_json: str = "",
    ) -> None:
        """Dispatch to the correct handler based on activity type."""
        activity_type = activity.get("type", "")

        # Normalise list types.
        if isinstance(activity_type, list):
            activity_type = activity_type[-1] if activity_type else ""

        activity_id = str(activity.get("id", ""))

        # Extract forward_depth if this is a forwarded activity
        _raw_depth = activity.get("_forward_depth", 0)
        incoming_depth = int(_raw_depth) if isinstance(_raw_depth, (int, float)) else 0

        # Before any activity-specific handling: upsert the remote actor.
        # This is non-blocking — a failed actor fetch must not abort processing.
        actor_uri = activity.get("actor", "")
        if isinstance(actor_uri, str) and actor_uri and _is_valid_https_uri(actor_uri):
            await self._upsert_remote_actor(session, actor_uri)

        try:
            match activity_type:
                case "Follow":
                    await self._handle_follow(session, activity)
                case "Accept":
                    await self._handle_accept(session, activity)
                case "Undo":
                    await self._handle_undo(session, activity)
                case "Create" | "Remix":
                    await self._handle_create(
                        session, activity,
                        raw_activity_json=raw_activity_json,
                        incoming_forward_depth=incoming_depth,
                    )
                case "Update":
                    await self._handle_update(session, activity)
                case "Delete":
                    await self._handle_delete(session, activity)
                case "Built":
                    await self._handle_built(session, activity)
                case "Pin":
                    await self._handle_pin(session, activity)
                case "Mirror":
                    await self._handle_mirror(session, activity)
                case "Like":
                    await self._handle_like(session, activity)
                case "Announce":
                    await self._handle_announce(session, activity)
                case "Add":
                    await self._handle_add(session, activity)
                case "Remove":
                    await self._handle_remove(session, activity)
                case _:
                    await self._handle_unknown(session, activity)
        except Exception:
            logger.exception(
                "Activity handler failed — marking inbox item as stored but not processed",
                activity_id=activity_id,
                type=activity_type,
            )
            # Roll back any work the handler started, but the InboxItemORM flush
            # (in process()) is already captured. Because the handler ran inside the
            # same session, we need to expire the session's identity map so the
            # InboxItemORM row is still visible after the partial rollback.  In
            # practice the caller (interface layer) controls the transaction; here
            # we simply do not re-raise so the 202 is still returned.
            return

        # Mark as processed on success.
        await self._inbox_repo.mark_processed(activity_id)

    # ------------------------------------------------------------------
    # Notification helper
    # ------------------------------------------------------------------

    async def _write_notification(
        self,
        session: AsyncSession,
        *,
        recipient_actor_id: str,
        type: str,
        from_actor_id: str | None,
        object_url: str | None = None,
    ) -> None:
        """Write a notification row. Best-effort: logs on failure, never raises."""
        if self._notification_repo is None:
            return
        try:
            await self._notification_repo.create(
                session,
                recipient_actor_id=recipient_actor_id,
                type=type,
                from_actor_id=from_actor_id,
                object_url=object_url,
            )
        except Exception:
            logger.exception(
                "Failed to write notification — activity processing continues",
                type=type,
                recipient=recipient_actor_id,
            )

    # ------------------------------------------------------------------
    # Remote actor upsert
    # ------------------------------------------------------------------

    async def _upsert_remote_actor(self, session: AsyncSession, actor_uri: str) -> None:
        """Fetch the remote actor's AP document and upsert an ActorORM row.

        Failure-tolerant: any error (network timeout, 404, invalid JSON, etc.)
        is logged and swallowed so inbox processing continues.

        This is called for EVERY inbound activity before activity-specific
        handling, ensuring we always have up-to-date actor metadata.
        """
        remote_repo = RemoteModelRepository(session)
        try:
            resp = await self._http_client.get(
                actor_uri,
                headers={"Accept": "application/activity+json"},
                timeout=_ACTOR_FETCH_TIMEOUT,
                follow_redirects=True,
            )
            resp.raise_for_status()
            doc: dict[str, object] = resp.json()
        except Exception:
            logger.warning(
                "Failed to fetch remote actor document — using URI-derived stub",
                actor=actor_uri,
            )
            # Fall back to minimal stub so processing can continue.
            await self._upsert_actor_stub(session, actor_uri)
            return

        if not isinstance(doc, dict):
            logger.warning(
                "Remote actor document is not a JSON object — using URI-derived stub",
                actor=actor_uri,
            )
            await self._upsert_actor_stub(session, actor_uri)
            return

        parsed = urlparse(actor_uri)
        domain = parsed.netloc
        # Extract username: prefer preferredUsername, fall back to last path segment.
        username_raw = doc.get("preferredUsername") or doc.get("name")
        username = (
            str(username_raw).strip()
            if username_raw
            else parsed.path.rstrip("/").split("/")[-1]
        )

        display_name_raw = doc.get("name") or doc.get("preferredUsername") or username
        display_name = str(display_name_raw).strip() or username

        bio_raw = doc.get("summary")
        bio = str(bio_raw).strip() if bio_raw else None

        inbox_url = str(doc.get("inbox", f"{actor_uri}/inbox"))
        outbox_url = str(doc.get("outbox", f"{actor_uri}/outbox"))
        followers_url = str(doc.get("followers", f"{actor_uri}/followers"))
        following_url = str(doc.get("following", f"{actor_uri}/following"))

        avatar_url: str | None = None
        icon = doc.get("icon")
        if isinstance(icon, dict):
            icon_url = icon.get("url")
            if isinstance(icon_url, str):
                avatar_url = icon_url

        public_key_pem = ""
        pk = doc.get("publicKey")
        if isinstance(pk, dict):
            pem = pk.get("publicKeyPem")
            if isinstance(pem, str):
                public_key_pem = pem

        try:
            await remote_repo.upsert_actor(
                actor_id=actor_uri,
                username=username,
                domain=domain,
                display_name=display_name,
                bio=bio,
                inbox_url=inbox_url,
                outbox_url=outbox_url,
                followers_url=followers_url,
                following_url=following_url,
                public_key_pem=public_key_pem,
                avatar_url=avatar_url,
            )
            logger.info("Remote actor upserted from AP document", actor=actor_uri)
        except Exception:
            logger.exception("Failed to upsert remote actor", actor=actor_uri)

    async def _upsert_actor_stub(self, session: AsyncSession, actor_uri: str) -> None:
        """Insert a minimal remote actor stub when the AP document cannot be fetched."""
        remote_repo = RemoteModelRepository(session)
        parsed = urlparse(actor_uri)
        username = parsed.path.rstrip("/").split("/")[-1]
        domain = parsed.netloc
        try:
            await remote_repo.upsert_actor(
                actor_id=actor_uri,
                username=username,
                domain=domain,
                display_name=username,
                bio=None,
                inbox_url=f"{actor_uri}/inbox",
                outbox_url=f"{actor_uri}/outbox",
                followers_url=f"{actor_uri}/followers",
                following_url=f"{actor_uri}/following",
                public_key_pem="",
                avatar_url=None,
            )
        except Exception:
            logger.exception("Failed to upsert remote actor stub", actor=actor_uri)

    # ------------------------------------------------------------------
    # Model materialisation helper
    # ------------------------------------------------------------------

    async def _materialise_model(
        self, session: AsyncSession, activity: dict[str, object]
    ) -> None:
        """Materialise a Model AP object into ModelORM + ModelVersionORM + TagORM rows.

        Called by both _handle_create and _handle_update.  Uses upsert semantics
        so re-delivery of the same activity is idempotent.
        """
        actor_uri = str(activity.get("actor", ""))
        activity_id = str(activity.get("id", ""))

        obj = activity.get("object")
        if not isinstance(obj, dict):
            logger.debug(
                "Create/Update activity has no embedded object dict — skipping materialisation",
                actor=actor_uri,
                id=activity_id,
            )
            return

        # Only materialise objects that look like Model objects.
        if not _is_model_object(obj):
            logger.debug(
                "Create/Update object is not a Model — skipping materialisation",
                type=obj.get("type"),
                actor=actor_uri,
                id=activity_id,
            )
            return

        # -- 1. Resolve author URI and ensure author actor row exists -------------
        author_uri = str(obj.get("attributedTo", actor_uri)) or actor_uri
        if not author_uri:
            author_uri = actor_uri

        # Ensure the author actor row exists before we insert the model (FK).
        # _dispatch already calls _upsert_remote_actor for the activity's actor
        # field, but attributedTo may differ.  We also cover the case where
        # _materialise_model is called directly in tests (bypassing _dispatch).
        await self._upsert_remote_actor(session, author_uri)

        # -- 2. Determine version URI and model URI ------------------------------
        version_uri = str(obj.get("id", ""))
        if not version_uri:
            logger.debug(
                "Model object missing 'id' — skipping materialisation",
                actor=actor_uri,
                id=activity_id,
            )
            return

        url_field = obj.get("url")
        url_field_str = str(url_field) if url_field else None
        model_uri = _extract_model_uri(version_uri, url_field_str)
        slug = _extract_slug(model_uri, version_uri)
        version_number = _extract_version_number(version_uri)

        # -- 3. Extract metadata -------------------------------------------------
        title = str(obj.get("name", slug))
        description = str(obj.get("content", obj.get("summary", "")))
        fmt = str(obj.get("format", "FCStd"))
        license_id = str(obj.get("license", "unknown"))
        published_at = _parse_published(obj)
        derived_from_raw = obj.get("derivedFrom")
        derived_from_url = str(derived_from_raw) if derived_from_raw else None

        # -- 4. Extract mainFile -------------------------------------------------
        main_file = obj.get("mainFile")
        if isinstance(main_file, dict):
            ipfs_href = str(main_file.get("href", ""))
            ipfs_cid = (
                ipfs_href.removeprefix("ipfs://").strip()
                if ipfs_href.startswith("ipfs://")
                else (ipfs_href or "unknown")
            )
            content_hash = str(main_file.get("contentHash", "sha256:unknown"))
            file_size = int(main_file.get("fileSize", 0))
            media_type = str(main_file.get("mediaType", "application/octet-stream"))
        else:
            ipfs_cid = "unknown"
            content_hash = "sha256:unknown"
            file_size = 0
            media_type = "application/octet-stream"

        # -- 5. Extract thumbnail CID --------------------------------------------
        thumbnail_cid: str | None = None
        thumbnail = obj.get("thumbnail")
        if isinstance(thumbnail, dict):
            thumb_href = str(thumbnail.get("href", ""))
            if thumb_href.startswith("ipfs://"):
                thumbnail_cid = thumb_href.removeprefix("ipfs://").strip() or None
        elif isinstance(thumbnail, str) and thumbnail.startswith("ipfs://"):
            thumbnail_cid = thumbnail.removeprefix("ipfs://").strip() or None

        # -- 6. Upsert model and version rows ------------------------------------
        remote_repo = RemoteModelRepository(session)

        await remote_repo.upsert_model(
            model_id=model_uri,
            slug=slug,
            author_id=author_uri,
            title=title,
            description=description,
            format=fmt,
            license=license_id,
            created_at=published_at,
        )
        logger.info(
            "Remote model materialised",
            model=model_uri,
            title=title,
            author=author_uri,
        )

        await remote_repo.upsert_model_version(
            version_id=version_uri,
            model_id=model_uri,
            version_number=version_number,
            ipfs_cid=ipfs_cid,
            content_hash=content_hash,
            file_size=file_size,
            media_type=media_type,
            thumbnail_cid=thumbnail_cid,
            derived_from_url=derived_from_url,
            published_at=published_at,
        )
        logger.info(
            "Remote model version materialised",
            version=version_uri,
            version_number=version_number,
        )

        # -- 7. Upsert tags ------------------------------------------------------
        tags_raw = obj.get("tag")
        if isinstance(tags_raw, list):
            for tag_item in tags_raw:
                if not isinstance(tag_item, dict):
                    continue
                tag_type = tag_item.get("type", "")
                tag_name = tag_item.get("name", "")
                if tag_type == "Hashtag" and isinstance(tag_name, str) and tag_name:
                    # Strip leading # if present.
                    clean_name = tag_name.lstrip("#")
                    if clean_name:
                        await remote_repo.upsert_tag(model_id=model_uri, name=clean_name)

    # ------------------------------------------------------------------
    # Handler implementations
    # ------------------------------------------------------------------

    async def _handle_follow(self, session: AsyncSession, activity: dict[str, object]) -> None:
        """
        Process Follow activity:
        1. Fetch or create remote actor record (ActorRepository)
        2. Create FollowORM if not already following
        3. Build Accept activity JSON
        4. Enqueue Accept delivery to follower's inbox
        5. (mark_processed called by _dispatch)
        """
        follower_uri = str(activity.get("actor", ""))
        following_uri = str(activity.get("object", ""))
        activity_id = str(activity.get("id", ""))

        if not follower_uri or not following_uri:
            logger.warning("Follow activity missing actor or object", id=activity_id)
            return

        # The actor was already upserted in _dispatch; fetch from repo.
        follower = await self._actor_repo.get_by_id(follower_uri)
        if follower is None:
            # Minimal stub fallback — should not normally be needed after _dispatch upsert.
            parsed = urlparse(follower_uri)
            username = parsed.path.lstrip("/").split("/")[-1]
            domain = parsed.netloc
            follower = ActorORM(
                id=follower_uri,
                username=username,
                domain=domain,
                display_name=username,
                inbox_url=f"{follower_uri}/inbox",
                outbox_url=f"{follower_uri}/outbox",
                followers_url=f"{follower_uri}/followers",
                following_url=f"{follower_uri}/following",
                public_key_pem="",
                private_key_pem=None,
                is_local=False,
            )
            await self._actor_repo.create(follower)

        # Idempotent: only create follow if it doesn't already exist.
        already_following = await self._actor_repo.is_following(follower_uri, following_uri)
        if not already_following:
            follow_orm = FollowORM(
                follower_id=follower_uri,
                following_id=following_uri,
                activity_id=activity_id,
            )
            await self._actor_repo.add_follow(follow_orm)
            logger.info(
                "Follow recorded",
                follower=follower_uri,
                following=following_uri,
            )

        # Build Accept activity and log intent.
        # Actual delivery via ARQ queue requires the local actor ORM and delivery_queue,
        # which InboxProcessor doesn't hold.  The Accept JSON is built here so it's
        # ready when full delivery wiring is added.
        following_actor = await self._actor_repo.get_by_id(following_uri)
        if following_actor is not None:
            accept_id = f"{following_uri}#accept-{activity_id.rsplit('/', 1)[-1]}"
            _accept_json = build_accept_activity(
                actor_orm=following_actor,
                follow_activity={
                    "id": activity_id,
                    "type": "Follow",
                    "actor": follower_uri,
                    "object": following_uri,
                },
                activity_id=accept_id,
            )
            logger.info(
                "Accept activity built — delivery enqueue not yet wired",
                follower_inbox=follower.inbox_url,
                accept_id=accept_id,
            )
        else:
            logger.info(
                "Accept not sent — following actor not found locally",
                following_uri=following_uri,
                activity_id=activity_id,
            )

        # Notify the followed actor if they are local.
        if await _is_local_actor(session, following_uri):
            await self._write_notification(
                session,
                recipient_actor_id=following_uri,
                type="follow",
                from_actor_id=follower_uri,
            )

    async def _handle_accept(self, session: AsyncSession, activity: dict[str, object]) -> None:
        """
        Process Accept activity (response to our Follow):
        Record the follow as confirmed. Update FollowORM status if tracked.
        """
        # The object of the Accept is either the original Follow activity URI or
        # the full Follow activity dict.
        obj = activity.get("object")
        if isinstance(obj, dict):
            follow_actor = str(obj.get("actor", ""))
            follow_object = str(obj.get("object", ""))
        elif isinstance(obj, str):
            # We don't have the follow details from just the URI; log and move on.
            logger.debug("Accept received for follow URI (no detail lookup)", object=obj)
            return
        else:
            return

        logger.info(
            "Accept activity processed — follow confirmed",
            follower=follow_actor,
            following=follow_object,
        )

    async def _handle_undo(self, session: AsyncSession, activity: dict[str, object]) -> None:
        """Dispatch Undo to the correct sub-handler based on the wrapped object type."""
        obj = activity.get("object")
        if isinstance(obj, dict):
            obj_type = obj.get("type", "")
            if isinstance(obj_type, list):
                obj_type = obj_type[-1] if obj_type else ""
            if obj_type == "Follow":
                await self._handle_undo_follow(session, activity)
            else:
                logger.debug("Undo of unknown type, ignoring", type=obj_type)
        else:
            logger.debug("Undo with non-dict object, ignoring", object=str(obj)[:100])

    async def _handle_undo_follow(self, session: AsyncSession, activity: dict[str, object]) -> None:
        """Remove the follow relationship."""
        obj = activity.get("object")
        if not isinstance(obj, dict):
            return
        follower_uri = str(obj.get("actor", ""))
        following_uri = str(obj.get("object", ""))
        if follower_uri and following_uri:
            await self._actor_repo.remove_follow(follower_uri, following_uri)
            logger.info(
                "Follow removed via Undo",
                follower=follower_uri,
                following=following_uri,
            )

    async def _handle_create(
        self,
        session: AsyncSession,
        activity: dict[str, object],
        raw_activity_json: str = "",
        incoming_forward_depth: int = 0,
    ) -> None:
        """Process Create{Model} or Create{Note} from a remote instance.

        For Note objects with inReplyTo matching a local URI: materialises a comment
        and triggers forwarding to the local owner's followers.
        """
        actor_uri = str(activity.get("actor", ""))
        obj = activity.get("object")

        if isinstance(obj, dict):
            obj_type = obj.get("type", "")
            if isinstance(obj_type, list):
                obj_type = obj_type[-1] if obj_type else ""

            in_reply_to = obj.get("inReplyTo")
            in_reply_to_str = str(in_reply_to) if isinstance(in_reply_to, str) else None

            if (
                obj_type == "Note"
                and in_reply_to_str is not None
                and self._comment_repo is not None
            ):
                await self._materialise_comment(
                    session,
                    obj,
                    actor_uri,
                    in_reply_to_str,
                    raw_activity_json=raw_activity_json,
                    incoming_forward_depth=incoming_forward_depth,
                )
                return

            # Standalone Note (no inReplyTo) — author's status update. Persist as
            # CommentORM(object_type='note', object_uri=author_uri) so it shows up
            # in /timeline/federated alongside model versions and builds.
            if (
                obj_type == "Note"
                and in_reply_to_str is None
                and self._comment_repo is not None
            ):
                await self._materialise_standalone_note(session, obj, actor_uri)
                return

        await self._materialise_model(session, activity)

        # Check for Build notification: Create activity whose object has inReplyTo
        # pointing to a local model URI (indicates a build reply).
        obj = activity.get("object")
        if isinstance(obj, dict):
            in_reply_to = obj.get("inReplyTo")
            if in_reply_to and isinstance(in_reply_to, str):
                create_model_result = await session.execute(
                    select(ModelORM).where(ModelORM.id == in_reply_to)
                )
                create_model_orm = create_model_result.scalar_one_or_none()
                if create_model_orm is not None and await _is_local_actor(
                    session, create_model_orm.author_id
                ):
                    await self._write_notification(
                        session,
                        recipient_actor_id=create_model_orm.author_id,
                        type="build",
                        from_actor_id=actor_uri,
                        object_url=in_reply_to,
                    )

    def _is_local_model_uri(self, uri: str) -> bool:
        """Return True if uri looks like a local model URI on this instance."""
        return bool(self._base_url) and uri.startswith(self._base_url) and "/users/" in uri

    def _is_local_uri(self, uri: str) -> bool:
        """Return True if uri starts with our base_url."""
        return bool(self._base_url) and uri.startswith(self._base_url)

    async def _resolve_local_object_owner(
        self, session: AsyncSession, object_uri: str
    ) -> tuple[str | None, str]:
        """Return (owner_actor_id, object_type) for a local URI, or (None, '') if not found.

        Checks Models, Build activities, and Collections in that order.
        """
        # 1. Try Model
        model_result = await session.execute(select(ModelORM).where(ModelORM.id == object_uri))
        model_orm = model_result.scalar_one_or_none()
        if model_orm is not None:
            return model_orm.author_id, "model"

        # 2. Try Build
        build_result = await session.execute(select(BuildORM).where(BuildORM.id == object_uri))
        build_orm = build_result.scalar_one_or_none()
        if build_orm is not None:
            return build_orm.builder_id, "build"

        # 3. Try Collection
        coll_result = await session.execute(
            select(CollectionORM).where(CollectionORM.id == object_uri)
        )
        coll_orm = coll_result.scalar_one_or_none()
        if coll_orm is not None:
            return coll_orm.owner_id, "collection"

        # 4. Try Comment (nested reply)
        from built.infrastructure.db.models import CommentORM  # local import to avoid circular
        comment_result = await session.execute(
            select(CommentORM).where(CommentORM.id == object_uri)
        )
        comment_orm = comment_result.scalar_one_or_none()
        if comment_orm is not None:
            return comment_orm.author_id, "comment"

        return None, ""

    async def _materialise_comment(
        self,
        session: AsyncSession,
        obj: dict[str, object],
        actor_uri: str,
        in_reply_to: str,
        raw_activity_json: str = "",
        incoming_forward_depth: int = 0,
    ) -> None:
        """Materialise an incoming Note as a comment.

        For local objects (model/build/collection on this instance): store, notify
        owner, and forward to their followers (depth-limited).
        For remote objects (model on another instance): store locally so the comment
        is queryable — no notification/forwarding.
        """
        owner_id, object_type = await self._resolve_local_object_owner(session, in_reply_to)
        if owner_id is None:
            # inReplyTo is a remote object (e.g. a model on another instance).
            # For forwarded comments, still materialise locally so the comment
            # can appear on this instance when viewing the remote model's thread.
            # We store it without a local owner — no notification, no re-forwarding.
            object_type = "model"

        note_id = str(obj.get("id", ""))
        if not note_id:
            logger.warning("Incoming Note has no id — skipping comment materialisation")
            return

        content_raw = obj.get("content") or obj.get("contentMap", {})
        if isinstance(content_raw, dict):
            content_html = str(next(iter(content_raw.values()), ""))
        else:
            content_html = str(content_raw)

        published_raw = obj.get("published")
        published_at: datetime
        if isinstance(published_raw, str):
            try:
                published_at = datetime.fromisoformat(published_raw.replace("Z", "+00:00"))
            except ValueError:
                published_at = datetime.now(UTC)
        else:
            published_at = datetime.now(UTC)

        assert self._comment_repo is not None  # guarded by caller
        try:
            await self._comment_repo.create(
                session,
                id=note_id,
                object_uri=in_reply_to,
                object_type=object_type,
                author_id=actor_uri,
                content_html=content_html,
                published_at=published_at,
            )
        except Exception:
            logger.exception(
                "Failed to materialise incoming comment",
                note_id=note_id,
                object_uri=in_reply_to,
            )
            return

        logger.info(
            "Incoming comment materialised",
            note_id=note_id,
            object_uri=in_reply_to,
            object_type=object_type,
        )

        # Notify local owner and forward to their followers (only for local objects)
        if owner_id is not None and await _is_local_actor(session, owner_id):
            await self._write_notification(
                session,
                recipient_actor_id=owner_id,
                type="comment",
                from_actor_id=actor_uri,
                object_url=note_id,
            )

            # Forward to local owner's followers (depth-limited)
            await self._forward_to_followers(
                session,
                owner_id=owner_id,
                raw_activity_json=raw_activity_json,
                incoming_depth=incoming_forward_depth,
            )

    async def _materialise_standalone_note(
        self,
        session: AsyncSession,
        obj: dict[str, object],
        actor_uri: str,
    ) -> None:
        """Persist an incoming standalone Note (no inReplyTo) as a status post.

        Stored with object_type='note' and object_uri=actor_uri so the federated
        timeline query (which filters CommentORM by object_type='note') picks it up.
        """
        note_id = str(obj.get("id", ""))
        if not note_id:
            logger.warning("Incoming standalone Note has no id — skipping")
            return

        content_raw = obj.get("content") or obj.get("contentMap", {})
        if isinstance(content_raw, dict):
            content_html = str(next(iter(content_raw.values()), ""))
        else:
            content_html = str(content_raw)

        published_raw = obj.get("published")
        published_at: datetime
        if isinstance(published_raw, str):
            try:
                published_at = datetime.fromisoformat(published_raw.replace("Z", "+00:00"))
            except ValueError:
                published_at = datetime.now(UTC)
        else:
            published_at = datetime.now(UTC)

        assert self._comment_repo is not None  # guarded by caller
        try:
            await self._comment_repo.create(
                session,
                id=note_id,
                object_uri=actor_uri,
                object_type="note",
                author_id=actor_uri,
                content_html=content_html,
                published_at=published_at,
            )
            logger.info(
                "Standalone Note materialised",
                note_id=note_id,
                actor=actor_uri,
            )
        except Exception:
            logger.exception(
                "Failed to materialise standalone Note",
                note_id=note_id,
                actor=actor_uri,
            )

    async def _forward_to_followers(
        self,
        session: AsyncSession,
        owner_id: str,
        raw_activity_json: str,
        incoming_depth: int,
    ) -> None:
        """Forward a received activity to the local owner's followers.

        Relays the original JSON unchanged (original sender's signature preserved).
        Only forwards if incoming_depth < forward_depth_limit.
        """
        next_depth = incoming_depth + 1
        if next_depth > self._forward_depth_limit:
            logger.debug(
                "Forward depth limit reached — not forwarding",
                depth=incoming_depth,
                limit=self._forward_depth_limit,
            )
            return

        if not raw_activity_json or self._delivery_queue is None:
            return

        # Collect follower inboxes for the local owner
        follower_result = await session.execute(
            select(ActorORM)
            .join(FollowORM, FollowORM.follower_id == ActorORM.id)
            .where(FollowORM.following_id == owner_id)
        )
        followers = list(follower_result.scalars().all())

        # Deduplicate by shared inbox if available, else use personal inbox
        seen_inboxes: set[str] = set()
        for follower in followers:
            inbox = follower.inbox_url
            if inbox and inbox not in seen_inboxes:
                seen_inboxes.add(inbox)
                await self._delivery_queue.enqueue(
                    session,
                    activity_json=raw_activity_json,
                    target_inbox=inbox,
                    actor_id=owner_id,
                    private_key_pem="",  # not used for forwarded
                    key_id="",            # not used for forwarded
                    origin="forwarded",
                    forward_depth=next_depth,
                )

        if seen_inboxes:
            logger.info(
                "Comment forwarded to followers",
                owner_id=owner_id,
                inbox_count=len(seen_inboxes),
                depth=next_depth,
            )

    async def _handle_update(self, session: AsyncSession, activity: dict[str, object]) -> None:
        """Process Update{Model} from a remote instance.

        Uses the same materialisation logic as Create — upsert semantics mean
        the result is idempotent regardless of whether the model exists already.
        """
        await self._materialise_model(session, activity)

    async def _handle_built(self, session: AsyncSession, activity: dict[str, object]) -> None:
        """
        Process Built activity from remote:
        1. Find the model version being built
        2. Create BuildORM (if model is local)
        3. Increment build count (implicit — BuildORM rows are counted)
        4. (mark_processed called by _dispatch)
        """
        builder_uri = str(activity.get("actor", ""))
        model_version_uri = str(activity.get("object", ""))
        activity_id = str(activity.get("id", ""))

        if not builder_uri or not model_version_uri:
            logger.warning("Built activity missing actor or object", id=activity_id)
            return

        # Only create a BuildORM if the model version is stored locally.
        result = await session.execute(
            select(ModelVersionORM).where(ModelVersionORM.id == model_version_uri)
        )
        version_orm = result.scalar_one_or_none()
        if version_orm is None:
            logger.debug(
                "Built activity references unknown model version — skipping",
                model_version=model_version_uri,
            )
            return

        # Builder actor was already upserted in _dispatch; fetch from repo for FK check.
        builder = await self._actor_repo.get_by_id(builder_uri)
        if builder is None:
            parsed = urlparse(builder_uri)
            username = parsed.path.lstrip("/").split("/")[-1]
            domain = parsed.netloc
            builder = ActorORM(
                id=builder_uri,
                username=username,
                domain=domain,
                display_name=username,
                inbox_url=f"{builder_uri}/inbox",
                outbox_url=f"{builder_uri}/outbox",
                followers_url=f"{builder_uri}/followers",
                following_url=f"{builder_uri}/following",
                public_key_pem="",
                private_key_pem=None,
                is_local=False,
            )
            await self._actor_repo.create(builder)

        build = BuildORM(
            id=activity_id,
            builder_id=builder_uri,
            model_version_id=model_version_uri,
        )
        await self._model_repo.add_build(build)
        logger.info(
            "BuildORM created from remote Built activity",
            builder=builder_uri,
            model_version=model_version_uri,
        )

        # Notify the model's author if they are local. Best-effort block.
        try:
            model_result = await session.execute(
                select(ModelORM)
                .join(ModelVersionORM, ModelVersionORM.model_id == ModelORM.id)
                .where(ModelVersionORM.id == model_version_uri)
            )
            model_orm = model_result.scalar_one_or_none()
            if model_orm is not None and await _is_local_actor(session, model_orm.author_id):
                await self._write_notification(
                    session,
                    recipient_actor_id=model_orm.author_id,
                    type="build",
                    from_actor_id=builder_uri,
                    object_url=model_version_uri,
                )
        except Exception:
            logger.exception(
                "Failed to look up model author for build notification",
                model_version=model_version_uri,
            )

    async def _handle_pin(self, session: AsyncSession, activity: dict[str, object]) -> None:
        """Process Pin activity — record that remote actor pinned our model."""
        actor_uri = str(activity.get("actor", ""))
        model_version_uri = str(activity.get("object", ""))
        activity_id = str(activity.get("id", ""))

        if not actor_uri or not model_version_uri:
            return

        result = await session.execute(
            select(ModelVersionORM).where(ModelVersionORM.id == model_version_uri)
        )
        version_orm = result.scalar_one_or_none()
        if version_orm is None:
            logger.debug(
                "Pin activity references unknown model version — skipping",
                model_version=model_version_uri,
            )
            return

        # Ensure pinner actor exists (already upserted in _dispatch, but defensive check).
        actor = await self._actor_repo.get_by_id(actor_uri)
        if actor is None:
            parsed = urlparse(actor_uri)
            username = parsed.path.lstrip("/").split("/")[-1]
            domain = parsed.netloc
            actor = ActorORM(
                id=actor_uri,
                username=username,
                domain=domain,
                display_name=username,
                inbox_url=f"{actor_uri}/inbox",
                outbox_url=f"{actor_uri}/outbox",
                followers_url=f"{actor_uri}/followers",
                following_url=f"{actor_uri}/following",
                public_key_pem="",
                private_key_pem=None,
                is_local=False,
            )
            await self._actor_repo.create(actor)

        pin = PinORM(
            actor_id=actor_uri,
            model_version_id=model_version_uri,
            activity_id=activity_id,
        )
        await self._model_repo.add_pin(pin)
        logger.info(
            "Pin recorded from remote actor",
            actor=actor_uri,
            model_version=model_version_uri,
        )

        # Notify the model's author if they are local. Best-effort block.
        try:
            pin_model_result = await session.execute(
                select(ModelORM)
                .join(ModelVersionORM, ModelVersionORM.model_id == ModelORM.id)
                .where(ModelVersionORM.id == model_version_uri)
            )
            pin_model_orm = pin_model_result.scalar_one_or_none()
            if pin_model_orm is not None and await _is_local_actor(
                session, pin_model_orm.author_id
            ):
                await self._write_notification(
                    session,
                    recipient_actor_id=pin_model_orm.author_id,
                    type="pin",
                    from_actor_id=actor_uri,
                    object_url=model_version_uri,
                )
        except Exception:
            logger.exception(
                "Failed to look up model author for pin notification — pin processing continues",
                model_version=model_version_uri,
            )

    async def _handle_mirror(self, session: AsyncSession, activity: dict[str, object]) -> None:
        """Process Mirror activity — record the remote instance as a mirror."""
        model_version_uri = str(activity.get("object", ""))
        cid = str(activity.get("cid", ""))
        gateway = str(activity.get("gateway", ""))
        activity_id = str(activity.get("id", ""))

        if not model_version_uri or not cid or not gateway:
            logger.warning("Mirror activity missing required fields", id=activity_id)
            return

        result = await session.execute(
            select(ModelVersionORM).where(ModelVersionORM.id == model_version_uri)
        )
        version_orm = result.scalar_one_or_none()
        if version_orm is None:
            logger.debug(
                "Mirror activity references unknown model version — skipping",
                model_version=model_version_uri,
            )
            return

        parsed_gateway = urlparse(gateway)
        instance_domain = parsed_gateway.netloc or gateway

        mirror = MirrorORM(
            model_version_id=model_version_uri,
            instance_domain=instance_domain,
            gateway_url=gateway,
            ipfs_cid=cid,
        )
        await self._model_repo.add_mirror(mirror)
        logger.info(
            "Mirror recorded",
            instance=instance_domain,
            cid=cid,
        )

    async def _handle_like(self, session: AsyncSession, activity: dict[str, object]) -> None:
        """Process Like — persist to LikeORM for accurate counts + unlike support."""
        actor_uri = str(activity.get("actor", ""))
        activity_id = str(activity.get("id", ""))
        obj = activity.get("object", "")
        if isinstance(obj, dict):
            obj_uri = str(obj.get("id", ""))
        else:
            obj_uri = str(obj)

        if not actor_uri or not obj_uri or not activity_id:
            return

        # Also handle Pin activities (wire format is Like for Mastodon compat)
        context = activity.get("@context", [])
        is_pin = isinstance(context, list) and any(
            "Pin" in str(c) for c in context
        )
        if is_pin:
            await self._handle_pin(session, activity)
            return

        # Persist like
        existing_like = await session.execute(
            select(LikeORM).where(
                LikeORM.actor_id == actor_uri,
                LikeORM.object_uri == obj_uri,
            )
        )
        if existing_like.scalar_one_or_none() is not None:
            return  # duplicate

        like_orm = LikeORM(
            actor_id=actor_uri,
            object_uri=obj_uri,
            activity_id=activity_id,
        )
        session.add(like_orm)
        await session.flush()

        # Notify local object owner
        owner_id, _ = await self._resolve_local_object_owner(session, obj_uri)
        if owner_id and await _is_local_actor(session, owner_id):
            await self._write_notification(
                session,
                recipient_actor_id=owner_id,
                type="mention",
                from_actor_id=actor_uri,
                object_url=obj_uri,
            )

        logger.debug("Like persisted", actor=actor_uri, object=obj_uri)

    async def _handle_delete(self, session: AsyncSession, activity: dict[str, object]) -> None:
        """Process Delete activity — replace cached remote object with Tombstone marker."""
        obj = activity.get("object", "")
        if isinstance(obj, dict):
            obj_uri = str(obj.get("id", ""))
        else:
            obj_uri = str(obj)

        if not obj_uri:
            return

        # Mark remote cached model as deleted. The models table has a deleted_at column.
        from sqlalchemy import update as sa_update
        from datetime import datetime, UTC as _UTC
        await session.execute(
            sa_update(ModelORM)
            .where(ModelORM.id == obj_uri)
            .values(deleted_at=datetime.now(_UTC))
        )
        await session.flush()
        logger.debug("Delete activity processed — tombstoned cached model", object_uri=obj_uri)

    async def _handle_add(self, session: AsyncSession, activity: dict[str, object]) -> None:
        """Process Add activity — add item to a local Collection."""
        actor_uri = str(activity.get("actor", ""))
        obj = activity.get("object", "")
        target = activity.get("target", "")

        if isinstance(obj, dict):
            item_uri = str(obj.get("id", ""))
        else:
            item_uri = str(obj)

        if isinstance(target, dict):
            collection_uri = str(target.get("id", ""))
        else:
            collection_uri = str(target)

        if not collection_uri or not item_uri:
            return

        # Only process if target is a local collection
        if not self._is_local_uri(collection_uri):
            return

        coll_result = await session.execute(
            select(CollectionORM).where(CollectionORM.id == collection_uri)
        )
        coll_orm = coll_result.scalar_one_or_none()
        if coll_orm is None:
            return

        # Verify the actor is the collection owner
        if coll_orm.owner_id != actor_uri:
            logger.warning(
                "Add activity rejected: actor is not collection owner",
                actor=actor_uri,
                collection=collection_uri,
            )
            return

        # Add the model to the collection (model_id = the item URI, which is an AP URI)
        existing = await session.execute(
            select(CollectionModelORM).where(
                CollectionModelORM.collection_id == collection_uri,
                CollectionModelORM.model_id == item_uri,
            )
        )
        if existing.scalar_one_or_none() is None:
            from sqlalchemy import func as sqlfunc
            max_pos_result = await session.execute(
                select(sqlfunc.max(CollectionModelORM.position)).where(
                    CollectionModelORM.collection_id == collection_uri
                )
            )
            max_pos = max_pos_result.scalar_one_or_none() or 0
            session.add(CollectionModelORM(
                collection_id=collection_uri,
                model_id=item_uri,
                position=max_pos + 1,
            ))
            await session.flush()

        logger.info("Add to collection processed", collection=collection_uri, item=item_uri)

    async def _handle_remove(self, session: AsyncSession, activity: dict[str, object]) -> None:
        """Process Remove activity — remove item from a local Collection."""
        actor_uri = str(activity.get("actor", ""))
        obj = activity.get("object", "")
        target = activity.get("target", "")

        if isinstance(obj, dict):
            item_uri = str(obj.get("id", ""))
        else:
            item_uri = str(obj)

        if isinstance(target, dict):
            collection_uri = str(target.get("id", ""))
        else:
            collection_uri = str(target)

        if not collection_uri or not item_uri or not self._is_local_uri(collection_uri):
            return

        coll_result = await session.execute(
            select(CollectionORM).where(CollectionORM.id == collection_uri)
        )
        coll_orm = coll_result.scalar_one_or_none()
        if coll_orm is None or coll_orm.owner_id != actor_uri:
            return

        item_result = await session.execute(
            select(CollectionModelORM).where(
                CollectionModelORM.collection_id == collection_uri,
                CollectionModelORM.model_id == item_uri,
            )
        )
        item_orm = item_result.scalar_one_or_none()
        if item_orm is not None:
            await session.delete(item_orm)
            await session.flush()

        logger.info("Remove from collection processed", collection=collection_uri, item=item_uri)

    async def _handle_announce(self, session: AsyncSession, activity: dict[str, object]) -> None:
        """Process Announce (boost/share) activity.

        Persists the boost to AnnounceORM so it appears in follower timelines.
        Notifies the model's author if the announced object is local.
        """
        from datetime import UTC as _UTC  # noqa: PLC0415

        actor_uri = str(activity.get("actor", ""))
        activity_id = str(activity.get("id", ""))
        object_raw = activity.get("object", "")
        if isinstance(object_raw, dict):
            object_uri = str(object_raw.get("id", ""))
        else:
            object_uri = str(object_raw)

        logger.debug("Announce activity received", actor=actor_uri, object=object_uri)

        if not object_uri or not actor_uri:
            return

        # Persist to announces table for timeline queries
        activity_id_key = activity_id or f"{actor_uri}#announce-{object_uri}"
        existing = await session.execute(
            select(AnnounceORM).where(
                AnnounceORM.actor_id == actor_uri,
                AnnounceORM.object_uri == object_uri,
            )
        )
        if existing.scalar_one_or_none() is None:
            published_raw = activity.get("published")
            from datetime import datetime as _dt  # noqa: PLC0415
            if isinstance(published_raw, str):
                try:
                    published_at = _dt.fromisoformat(published_raw.replace("Z", "+00:00"))
                except ValueError:
                    published_at = _dt.now(_UTC)
            else:
                published_at = _dt.now(_UTC)

            session.add(AnnounceORM(
                id=activity_id_key,
                actor_id=actor_uri,
                object_uri=object_uri,
                published_at=published_at,
            ))
            await session.flush()

        # Notify the model's author if the announced object is a local model.
        # Check both model URI and model version URI forms.
        announce_model_result = await session.execute(
            select(ModelORM).where(
                (ModelORM.id == object_uri)
            )
        )
        announce_model_orm = announce_model_result.scalar_one_or_none()
        if announce_model_orm is None:
            # Try via version URI
            announce_model_result2 = await session.execute(
                select(ModelORM)
                .join(ModelVersionORM, ModelVersionORM.model_id == ModelORM.id)
                .where(ModelVersionORM.id == object_uri)
            )
            announce_model_orm = announce_model_result2.scalar_one_or_none()

        if announce_model_orm is not None and await _is_local_actor(
            session, announce_model_orm.author_id
        ):
            await self._write_notification(
                session,
                recipient_actor_id=announce_model_orm.author_id,
                type="mention",
                from_actor_id=actor_uri,
                object_url=object_uri,
            )

    async def _handle_unknown(self, session: AsyncSession, activity: dict[str, object]) -> None:
        """Log unknown activity types at debug level and mark processed."""
        logger.debug(
            "Unknown activity type received",
            type=activity.get("type"),
            actor=activity.get("actor"),
            id=activity.get("id"),
        )
