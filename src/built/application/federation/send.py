"""FederationSendService — enqueues activities for delivery to remote followers.

Same-instance followers are detected by ActorORM.is_local. Local delivery is
handled by the inbox handler processing the activity directly; we only enqueue
remote HTTP deliveries here.
"""

from sqlalchemy.ext.asyncio import AsyncSession

from built.infrastructure.db.models import ActorORM
from built.infrastructure.db.repositories.actors import ActorRepository
from built.infrastructure.federation.delivery import DeliveryQueue


class FederationSendService:
    """Enqueues activities for delivery to remote followers."""

    def __init__(self, actor_repo: ActorRepository, delivery_queue: DeliveryQueue) -> None:
        self._actor_repo = actor_repo
        self._queue = delivery_queue

    async def deliver_to_followers(
        self,
        session: AsyncSession,
        activity_json: str,
        actor_orm: ActorORM,
    ) -> None:
        """Look up all followers of actor_orm and enqueue delivery to each remote inbox.

        Same-instance followers (is_local=True) are skipped — they receive activities
        via local inbox dispatch, not via outbound HTTP.
        """
        # Fetch all followers without pagination; fan-out is bounded by follower count.
        followers = await self._actor_repo.get_followers(
            actor_id=actor_orm.id, limit=10_000, cursor=None
        )
        for follower in followers:
            if follower.is_local:
                # Local followers receive the activity through local inbox dispatch.
                continue
            await self._enqueue_for_actor(session, activity_json, follower.inbox_url, actor_orm)

    async def deliver_to_inbox(
        self,
        session: AsyncSession,
        activity_json: str,
        target_inbox: str,
        actor_orm: ActorORM,
    ) -> None:
        """Enqueue a single delivery to a specific inbox."""
        await self._enqueue_for_actor(session, activity_json, target_inbox, actor_orm)

    async def _enqueue_for_actor(
        self,
        session: AsyncSession,
        activity_json: str,
        target_inbox: str,
        actor_orm: ActorORM,
    ) -> None:
        """Enqueue one delivery task. Raises ValueError if actor has no private key."""
        if actor_orm.private_key_pem is None:
            raise ValueError(
                f"Actor {actor_orm.id} has no private key — cannot sign outbound delivery"
            )
        key_id = f"{actor_orm.id}#main-key"
        await self._queue.enqueue(
            session=session,
            activity_json=activity_json,
            target_inbox=target_inbox,
            actor_id=actor_orm.id,
            private_key_pem=actor_orm.private_key_pem,
            key_id=key_id,
        )
