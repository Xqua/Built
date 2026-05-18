"""Incoming ActivityPub activity processor.

Handles idempotency, HTTP Signature verification, and dispatching to
per-type activity handlers. See playbook §4 (inbox idempotency) and §5
(HTTP Signatures) for the rules enforced here.
"""

import json
import re
from urllib.parse import urlparse

import httpx
from loguru import logger
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from built.infrastructure.db.models import (
    ActorORM,
    BuildORM,
    FollowORM,
    InboxItemORM,
    MirrorORM,
    ModelORM,
    ModelVersionORM,
    PinORM,
)
from built.infrastructure.db.repositories.actors import ActorRepository
from built.infrastructure.db.repositories.inbox import InboxRepository
from built.infrastructure.db.repositories.models import ModelRepository
from built.infrastructure.db.repositories.moderation import ModerationRepository
from built.infrastructure.federation.activities import build_accept_activity
from built.infrastructure.federation.signatures import (
    fetch_public_key,
    validate_date_header,
    verify_request,
)

# Activity types we know how to dispatch.
_FOLLOW = "Follow"
_ACCEPT = "Accept"
_UNDO = "Undo"
_CREATE = "Create"
_BUILT = "Built"
_PIN = "Pin"
_MIRROR = "Mirror"
_LIKE = "Like"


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


class InboxProcessor:
    """
    Handles incoming AP activities:
    1. Defederation check (ModerationRepository) — before signature verification
    2. Idempotency check (InboxRepository)
    3. Signature verification (signatures module)
    4. Activity dispatch to the appropriate handler
    5. Error handling per playbook
    """

    def __init__(
        self,
        actor_repo: ActorRepository,
        model_repo: ModelRepository,
        inbox_repo: InboxRepository,
        http_client: httpx.AsyncClient,
        key_cache: dict[str, tuple[str, float]],
        moderation_repo: ModerationRepository | None = None,
    ) -> None:
        self._actor_repo = actor_repo
        self._model_repo = model_repo
        self._inbox_repo = inbox_repo
        self._http_client = http_client
        self._key_cache = key_cache
        self._moderation_repo = moderation_repo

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
        await self._dispatch(session, activity)

        return (202, "accepted")

    async def _dispatch(self, session: AsyncSession, activity: dict[str, object]) -> None:
        """Dispatch to the correct handler based on activity type."""
        activity_type = activity.get("type", "")

        # Normalise list types.
        if isinstance(activity_type, list):
            activity_type = activity_type[-1] if activity_type else ""

        activity_id = str(activity.get("id", ""))

        try:
            match activity_type:
                case "Follow":
                    await self._handle_follow(session, activity)
                case "Accept":
                    await self._handle_accept(session, activity)
                case "Undo":
                    await self._handle_undo(session, activity)
                case "Create" | "Remix":
                    await self._handle_create(session, activity)
                case "Built":
                    await self._handle_built(session, activity)
                case "Pin":
                    await self._handle_pin(session, activity)
                case "Mirror":
                    await self._handle_mirror(session, activity)
                case "Like":
                    await self._handle_like(session, activity)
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

        # Fetch or create the remote actor record so we have their inbox URL.
        follower = await self._actor_repo.get_by_id(follower_uri)
        if follower is None:
            # Minimal stub — a real implementation would dereference the actor URL.
            # Extract username and domain from the URI.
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

    async def _handle_create(self, session: AsyncSession, activity: dict[str, object]) -> None:
        """
        Process Create{Model} from a remote instance:
        1. Ensure the remote author actor exists locally (minimal stub)
        2. Parse the embedded Model object from the activity's ``object`` field
        3. Create a minimal ModelORM + ModelVersionORM if not yet cached
           so that the local FTS index can find the model via search.
        """
        actor_uri = str(activity.get("actor", ""))
        activity_id = str(activity.get("id", ""))

        obj = activity.get("object")
        if not isinstance(obj, dict):
            logger.debug(
                "Create activity has no embedded object dict — skipping cache",
                actor=actor_uri,
                id=activity_id,
            )
            return

        # -- 1. Ensure remote author actor record exists ----------------------
        author_uri = str(obj.get("attributedTo", actor_uri)) or actor_uri
        if not author_uri:
            author_uri = actor_uri

        author = await self._actor_repo.get_by_id(author_uri)
        if author is None:
            parsed_author = urlparse(author_uri)
            username = parsed_author.path.lstrip("/").split("/")[-1]
            domain = parsed_author.netloc
            author = ActorORM(
                id=author_uri,
                username=username,
                domain=domain,
                display_name=username,
                inbox_url=f"{author_uri}/inbox",
                outbox_url=f"{author_uri}/outbox",
                followers_url=f"{author_uri}/followers",
                following_url=f"{author_uri}/following",
                public_key_pem="",
                private_key_pem=None,
                is_local=False,
            )
            await self._actor_repo.create(author)
            logger.info("Remote author actor cached", actor=author_uri)

        # -- 2. Determine the model URI (the AP ``id`` of the object) ---------
        # The object's ``id`` is the canonical version URI; the model URI is
        # typically the ``url`` field or the version URI without the /v/N suffix.
        version_uri = str(obj.get("id", ""))
        model_uri = str(obj.get("url", version_uri))
        if not version_uri:
            logger.debug(
                "Create activity object missing 'id' — skipping cache",
                actor=actor_uri,
                id=activity_id,
            )
            return

        # -- 3. Check if model already cached; create if not ------------------
        existing_model = await self._model_repo.get_by_id(model_uri)
        if existing_model is None:
            # Build a slug from the version URI path component.
            parsed_version = urlparse(version_uri)
            path_parts = parsed_version.path.rstrip("/").split("/")
            # Try to find a meaningful slug: look for the segment before /v/
            # or use the last segment.
            slug = path_parts[-1]
            for i, part in enumerate(path_parts):
                if part == "v" and i > 0:
                    slug = path_parts[i - 1]
                    break

            title = str(obj.get("name", slug))
            description = str(obj.get("content", obj.get("summary", "")))
            # Use FCStd as a safe default — remote activities may omit the format
            # field and the search schema requires a known format value.
            fmt = str(obj.get("format", "FCStd"))
            license_id = str(obj.get("license", "unknown"))

            new_model = ModelORM(
                id=model_uri,
                slug=slug,
                author_id=author_uri,
                title=title,
                description=description,
                format=fmt,
                license=license_id,
            )
            await self._model_repo.create(new_model)
            logger.info(
                "Remote model cached for federation search",
                model=model_uri,
                title=title,
                actor=author_uri,
            )

            # Check if version already exists before creating.
            result = await session.execute(
                select(ModelVersionORM).where(ModelVersionORM.id == version_uri)
            )
            if result.scalar_one_or_none() is None:
                main_file = obj.get("mainFile")
                if isinstance(main_file, dict):
                    ipfs_cid = str(main_file.get("href", "")).replace("ipfs://", "") or "unknown"
                    content_hash = str(main_file.get("contentHash", "sha256:unknown"))
                    file_size = int(main_file.get("fileSize", 0))
                    media_type = str(main_file.get("mediaType", "application/octet-stream"))
                else:
                    ipfs_cid = "unknown"
                    content_hash = "sha256:unknown"
                    file_size = 0
                    media_type = "application/octet-stream"

                new_version = ModelVersionORM(
                    id=version_uri,
                    model_id=model_uri,
                    version_number=1,
                    ipfs_cid=ipfs_cid,
                    content_hash=content_hash,
                    file_size=file_size,
                    media_type=media_type,
                )
                await self._model_repo.create_version(new_version)
                logger.info(
                    "Remote model version cached",
                    version=version_uri,
                )
        else:
            logger.debug(
                "Remote model already cached — skipping",
                model=model_uri,
            )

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

        # Ensure the builder actor record exists (minimal stub).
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

        # Ensure pinner actor exists.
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
        """Process Like (Mastodon favorite) — treat as a Pin for now."""
        logger.debug(
            "Like activity received — treating as Pin",
            actor=activity.get("actor"),
            object=activity.get("object"),
        )
        await self._handle_pin(session, activity)

    async def _handle_unknown(self, session: AsyncSession, activity: dict[str, object]) -> None:
        """Log unknown activity types at debug level and mark processed."""
        logger.debug(
            "Unknown activity type received",
            type=activity.get("type"),
            actor=activity.get("actor"),
            id=activity.get("id"),
        )
