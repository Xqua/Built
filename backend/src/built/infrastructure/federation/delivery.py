"""Delivery queue — persists outbound activities and delivers them with retry/backoff.

Background service exception: run() opens its own DB session per batch because it has no
route-handler scope. session.commit() inside run() is permitted per playbook §5.
"""

import asyncio
from datetime import UTC, datetime, timedelta

import httpx
from loguru import logger
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

import built.infrastructure.db.base as _db_base
from built.infrastructure.db.models import DeliveryQueueORM
from built.infrastructure.federation.signatures import sign_request

MAX_ATTEMPTS: int = 5
# Backoff delays in seconds: 10s, 1m, 5m, 30m, 2h
BACKOFF_SECONDS: list[int] = [10, 60, 300, 1800, 7200]

_POLL_INTERVAL_SECONDS: int = 5


class DeliveryQueue:
    """Persists outbound activities and delivers them with retry/backoff."""

    def __init__(self, http_client: httpx.AsyncClient) -> None:
        self._http = http_client

    async def enqueue(
        self,
        session: AsyncSession,
        activity_json: str,
        target_inbox: str,
        actor_id: str,
        private_key_pem: str,
        key_id: str,
        origin: str = "local",
        forward_depth: int = 0,
    ) -> DeliveryQueueORM:
        """Persist a delivery task. Caller is responsible for committing the session.

        For origin='forwarded', private_key_pem and key_id are ignored at send time
        — the original sender's signature travels with the activity unchanged.
        """
        item = DeliveryQueueORM(
            activity_json=activity_json,
            target_inbox=target_inbox,
            actor_id=actor_id,
            private_key_pem=private_key_pem,
            key_id=key_id,
            origin=origin,
            forward_depth=forward_depth,
            attempts=0,
            succeeded=False,
            failed=False,
        )
        session.add(item)
        await session.flush()
        await session.refresh(item)
        return item

    async def process_due(self, session: AsyncSession) -> int:
        """Process all due deliveries. Returns count of items attempted.

        Signing happens immediately before each HTTP call so the Date header is
        accurate at the moment of transmission (playbook §5 HTTP Signatures).
        """
        now = datetime.now(tz=UTC)
        result = await session.execute(
            select(DeliveryQueueORM)
            .where(
                DeliveryQueueORM.succeeded.is_(False),
                DeliveryQueueORM.failed.is_(False),
                DeliveryQueueORM.next_attempt_at <= now,
            )
            .order_by(DeliveryQueueORM.next_attempt_at)
        )
        items = list(result.scalars().all())

        for item in items:
            await self._attempt(session, item)

        return len(items)

    async def _attempt(self, session: AsyncSession, item: DeliveryQueueORM) -> None:
        """Attempt delivery for one queue item and update its state.

        Forwarded activities (origin='forwarded') are relayed without re-signing —
        the original sender's signature is already embedded in the activity JSON.
        """
        body = item.activity_json.encode()
        headers: dict[str, str] = {"Content-Type": "application/activity+json"}

        try:
            if item.origin == "forwarded":
                # Relay as-is — do NOT add a new Signature header
                response = await self._http.post(
                    item.target_inbox,
                    content=body,
                    headers=headers,
                )
            else:
                signed_headers = await sign_request(
                    method="POST",
                    url=item.target_inbox,
                    headers=headers,
                    body=body,
                    private_key_pem=item.private_key_pem,
                    key_id=item.key_id,
                )
                response = await self._http.post(
                    item.target_inbox,
                    content=body,
                    headers=signed_headers,
                )
            status = response.status_code
        except Exception as exc:
            # Network error or signing failure — treat as transient.
            logger.warning(
                "Federation delivery network error",
                target_inbox=item.target_inbox,
                actor_id=item.actor_id,
                item_id=item.id,
                error=str(exc),
            )
            self._schedule_retry(item)
            return

        if 200 <= status < 300:
            item.succeeded = True
            item.last_attempt_at = datetime.now(tz=UTC)
            logger.info(
                "Federation delivery succeeded",
                target_inbox=item.target_inbox,
                actor_id=item.actor_id,
                item_id=item.id,
                status=status,
            )
        elif 400 <= status < 500 and status != 429:
            # Client error other than rate-limit: permanent failure, do not retry.
            item.failed = True
            item.last_attempt_at = datetime.now(tz=UTC)
            logger.warning(
                "Federation delivery permanent failure — 4xx response",
                target_inbox=item.target_inbox,
                actor_id=item.actor_id,
                item_id=item.id,
                status=status,
            )
        else:
            # 5xx, 429, or unexpected range: transient, schedule retry.
            logger.warning(
                "Federation delivery transient failure",
                target_inbox=item.target_inbox,
                actor_id=item.actor_id,
                item_id=item.id,
                status=status,
            )
            self._schedule_retry(item)

    def _schedule_retry(self, item: DeliveryQueueORM) -> None:
        """Increment attempts and compute next_attempt_at via backoff; mark failed if exhausted."""
        item.attempts += 1
        item.last_attempt_at = datetime.now(tz=UTC)

        if item.attempts >= MAX_ATTEMPTS:
            item.failed = True
            logger.warning(
                "Federation delivery exhausted all retries — marking failed",
                target_inbox=item.target_inbox,
                actor_id=item.actor_id,
                item_id=item.id,
                attempts=item.attempts,
            )
            return

        delay = (
            BACKOFF_SECONDS[item.attempts - 1]
            if item.attempts <= len(BACKOFF_SECONDS)
            else BACKOFF_SECONDS[-1]
        )
        item.next_attempt_at = datetime.now(tz=UTC) + timedelta(seconds=delay)

    async def run(self) -> None:
        """Background service loop. Runs indefinitely, polling every 5 seconds.

        Opens its own DB session per batch — permitted exception per playbook §5.
        """
        logger.info("Federation delivery queue started")
        while True:
            try:
                # Re-read AsyncSessionLocal from the module each iteration:
                # the module-level import captures None at load time; the engine
                # is created later during app lifespan.  Reading via the module
                # reference always gets the live value.
                session_factory = _db_base.AsyncSessionLocal
                if session_factory is None:
                    # Engine not yet initialised; wait and retry.
                    await asyncio.sleep(_POLL_INTERVAL_SECONDS)
                    continue

                async with session_factory() as session:
                    count = await self.process_due(session)
                    await session.commit()
                    if count:
                        logger.debug("Delivery batch processed", attempted=count)
            except Exception:
                logger.exception("Delivery service loop error")

            await asyncio.sleep(_POLL_INTERVAL_SECONDS)
