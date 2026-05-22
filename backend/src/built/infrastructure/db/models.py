from datetime import datetime

from sqlalchemy import (
    BigInteger,
    Boolean,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from built.infrastructure.db.base import Base


class ActorORM(Base):
    __tablename__ = "actors"

    id: Mapped[str] = mapped_column(String, primary_key=True)  # full AP URI
    username: Mapped[str] = mapped_column(String(50), nullable=False)
    domain: Mapped[str] = mapped_column(String(255), nullable=False)
    display_name: Mapped[str] = mapped_column(String(200), nullable=False)
    bio: Mapped[str | None] = mapped_column(Text, nullable=True)
    inbox_url: Mapped[str] = mapped_column(String(500), nullable=False)
    outbox_url: Mapped[str] = mapped_column(String(500), nullable=False)
    followers_url: Mapped[str] = mapped_column(String(500), nullable=False)
    following_url: Mapped[str] = mapped_column(String(500), nullable=False)
    public_key_pem: Mapped[str] = mapped_column(Text, nullable=False)
    private_key_pem: Mapped[str | None] = mapped_column(Text, nullable=True)  # None for remote
    is_local: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    password_hash: Mapped[str | None] = mapped_column(String(255), nullable=True)  # None for remote
    avatar_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    intent: Mapped[str | None] = mapped_column(String(50), nullable=True)
    # "design" | "build" | "watch"
    settings_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    # JSON string: { "privacy": {...}, "notification_prefs": {...} }
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), onupdate=func.now(), server_default=func.now()
    )
    # Soft-delete: set by account deletion; actor URI returns 410 Gone after this is set.
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        UniqueConstraint("username", "domain", name="uq_actors_username_domain"),
        Index("ix_actors_username_domain", "username", "domain"),
    )


class FollowORM(Base):
    __tablename__ = "follows"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    follower_id: Mapped[str] = mapped_column(String, ForeignKey("actors.id", ondelete="CASCADE"))
    following_id: Mapped[str] = mapped_column(String, ForeignKey("actors.id", ondelete="CASCADE"))
    activity_id: Mapped[str] = mapped_column(String(500), nullable=False)  # AP Follow activity URI
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (UniqueConstraint("follower_id", "following_id", name="uq_follows"),)


class ModelORM(Base):
    __tablename__ = "models"

    id: Mapped[str] = mapped_column(String, primary_key=True)  # full AP URI (canonical URL)
    slug: Mapped[str] = mapped_column(String(80), nullable=False)
    author_id: Mapped[str] = mapped_column(String, ForeignKey("actors.id", ondelete="CASCADE"))
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    format: Mapped[str] = mapped_column(String(50), nullable=False)  # FCStd, OpenSCAD, etc.
    license: Mapped[str] = mapped_column(String(100), nullable=False)  # SPDX identifier
    is_parametric: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default=text("false")
    )
    status: Mapped[str] = mapped_column(
        String(20), nullable=False, default="published", server_default=text("'published'")
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        UniqueConstraint("author_id", "slug", name="uq_model_author_slug"),
        Index("ix_models_author_id", "author_id"),
        # GIN index for PostgreSQL full-text search over title + description.
        Index(
            "ix_models_fts",
            func.to_tsvector(
                "english",
                func.coalesce(func.cast(func.text("title"), Text), "")
                + " "
                + func.coalesce(func.cast(func.text("description"), Text), ""),
            ),
            postgresql_using="gin",
        ),
    )


class ModelVersionORM(Base):
    __tablename__ = "model_versions"

    id: Mapped[str] = mapped_column(String, primary_key=True)  # full AP URI of the version
    model_id: Mapped[str] = mapped_column(String, ForeignKey("models.id", ondelete="CASCADE"))
    version_number: Mapped[int] = mapped_column(Integer, nullable=False)
    ipfs_cid: Mapped[str] = mapped_column(String(100), nullable=False)
    content_hash: Mapped[str] = mapped_column(String(100), nullable=False)  # sha256:...
    file_size: Mapped[int] = mapped_column(BigInteger, nullable=False)
    media_type: Mapped[str] = mapped_column(String(100), nullable=False)
    thumbnail_cid: Mapped[str | None] = mapped_column(String(100), nullable=True)
    derived_from_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    changelog: Mapped[str | None] = mapped_column(Text, nullable=True)
    specs: Mapped[dict[str, object] | None] = mapped_column(JSONB, nullable=True)
    visibility: Mapped[str] = mapped_column(
        String(20), nullable=False, server_default="public"
    )
    published_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (UniqueConstraint("model_id", "version_number", name="uq_model_version"),)


class BuildORM(Base):
    """A 'Built' activity — someone physically made this model."""

    __tablename__ = "builds"

    id: Mapped[str] = mapped_column(String, primary_key=True)  # AP activity URI
    builder_id: Mapped[str] = mapped_column(String, ForeignKey("actors.id", ondelete="CASCADE"))
    model_version_id: Mapped[str] = mapped_column(
        String, ForeignKey("model_versions.id", ondelete="CASCADE")
    )
    photo_cid: Mapped[str | None] = mapped_column(String(100), nullable=True)  # legacy single-photo
    photo_cids: Mapped[list[str] | None] = mapped_column(JSONB, nullable=True)
    material: Mapped[str | None] = mapped_column(String(100), nullable=True)
    machine: Mapped[str | None] = mapped_column(String(100), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("builder_id", "model_version_id", name="uq_build_per_version"),
    )


class PinORM(Base):
    """A user has pinned a model version — their instance keeps an IPFS replica."""

    __tablename__ = "pins"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    actor_id: Mapped[str] = mapped_column(String, ForeignKey("actors.id", ondelete="CASCADE"))
    model_version_id: Mapped[str] = mapped_column(
        String, ForeignKey("model_versions.id", ondelete="CASCADE")
    )
    activity_id: Mapped[str] = mapped_column(String(500), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (UniqueConstraint("actor_id", "model_version_id", name="uq_pin"),)


class AnnounceORM(Base):
    """Received Announce (boost) activity — stored so boosts appear in follower timelines."""

    __tablename__ = "announces"

    id: Mapped[str] = mapped_column(Text, primary_key=True)  # AP Announce activity URI
    actor_id: Mapped[str] = mapped_column(Text, nullable=False)   # who boosted
    object_uri: Mapped[str] = mapped_column(Text, nullable=False)  # what was boosted
    published_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("actor_id", "object_uri", name="uq_announce_actor_object"),
        Index("ix_announces_actor_id", "actor_id"),
        Index("ix_announces_object_uri", "object_uri"),
        Index("ix_announces_published_at", "published_at"),
    )


class MirrorORM(Base):
    """A remote instance has announced it holds a replica of a CID."""

    __tablename__ = "mirrors"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    model_version_id: Mapped[str] = mapped_column(
        String, ForeignKey("model_versions.id", ondelete="CASCADE")
    )
    instance_domain: Mapped[str] = mapped_column(String(255), nullable=False)
    gateway_url: Mapped[str] = mapped_column(String(500), nullable=False)
    ipfs_cid: Mapped[str] = mapped_column(String(100), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (UniqueConstraint("model_version_id", "instance_domain", name="uq_mirror"),)


class InboxItemORM(Base):
    """Received AP activities — used for idempotency checks and audit trail."""

    __tablename__ = "inbox_items"

    activity_id: Mapped[str] = mapped_column(String(500), primary_key=True)  # AP activity URI
    actor_id: Mapped[str] = mapped_column(String, nullable=False)  # sender
    activity_type: Mapped[str] = mapped_column(String(50), nullable=False)
    raw_json: Mapped[str] = mapped_column(Text, nullable=False)  # full AP JSON
    processed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    received_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (Index("ix_inbox_actor", "actor_id"),)


class TagORM(Base):
    __tablename__ = "tags"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    model_id: Mapped[str] = mapped_column(String, ForeignKey("models.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(String(50), nullable=False)

    __table_args__ = (
        UniqueConstraint("model_id", "name", name="uq_tag"),
        Index("ix_tags_name", "name"),
    )


class DeliveryQueueORM(Base):
    __tablename__ = "delivery_queue"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    activity_json: Mapped[str] = mapped_column(Text, nullable=False)  # full AP JSON
    target_inbox: Mapped[str] = mapped_column(String(500), nullable=False)  # remote inbox URL
    actor_id: Mapped[str] = mapped_column(String, nullable=False)  # sending actor
    private_key_pem: Mapped[str] = mapped_column(Text, nullable=False)  # sender's key
    key_id: Mapped[str] = mapped_column(String(500), nullable=False)  # e.g. .../users/leo#main-key
    # "local" = originated here (sign before send); "forwarded" = relay as-is (do NOT re-sign)
    origin: Mapped[str] = mapped_column(String(20), nullable=False, default="local", server_default=text("'local'"))
    forward_depth: Mapped[int] = mapped_column(Integer, nullable=False, default=0, server_default=text("0"))
    attempts: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    last_attempt_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    next_attempt_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    succeeded: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    failed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)  # perm failure
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        # Partial index: only index rows that still need processing.
        Index(
            "ix_delivery_queue_next",
            "next_attempt_at",
            postgresql_where=text("NOT succeeded AND NOT failed"),
        ),
    )


class BlockORM(Base):
    """Actor-level block (user blocks another user)."""

    __tablename__ = "blocks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    blocker_id: Mapped[str] = mapped_column(String, ForeignKey("actors.id", ondelete="CASCADE"))
    blocked_id: Mapped[str] = mapped_column(String, nullable=False)  # can be remote (no FK)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (UniqueConstraint("blocker_id", "blocked_id", name="uq_block"),)


class DefederationORM(Base):
    """Instance-level defederation (admin blocks a domain)."""

    __tablename__ = "defederations"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    domain: Mapped[str] = mapped_column(String(255), nullable=False, unique=True)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    added_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class ModerationLogORM(Base):
    """Public append-only moderation log (Lemmy pattern).

    Each entry records an operator action: suspend, limit, defederate.
    Exposed at GET /moderation/log — public, no auth required.
    """

    __tablename__ = "moderation_log"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    action: Mapped[str] = mapped_column(String(50), nullable=False)
    # "suspend_actor" | "limit_actor" | "defederate_domain" | "unsuspend_actor"
    target_uri: Mapped[str | None] = mapped_column(Text, nullable=True)   # actor AP URI if actor action
    target_domain: Mapped[str | None] = mapped_column(String(255), nullable=True)  # domain if defederation
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    moderator_id: Mapped[str] = mapped_column(String, ForeignKey("actors.id"), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (Index("ix_moderation_log_created_at", "created_at"),)


class ReportORM(Base):
    """User report of a model or actor. Local mod queue — never federated."""

    __tablename__ = "reports"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    reporter_id: Mapped[str] = mapped_column(String, ForeignKey("actors.id"), nullable=False)
    target_uri: Mapped[str] = mapped_column(Text, nullable=False)  # reported object AP URI
    target_type: Mapped[str] = mapped_column(String(20), nullable=False)  # "model" | "actor"
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    resolved: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (Index("ix_reports_target_uri", "target_uri"),)


class NotificationORM(Base):
    __tablename__ = "notifications"

    id: Mapped[str] = mapped_column(String, primary_key=True)  # UUID string
    recipient_actor_id: Mapped[str] = mapped_column(
        String, ForeignKey("actors.id", ondelete="CASCADE"), nullable=False
    )
    type: Mapped[str] = mapped_column(String(20), nullable=False)
    # "follow" | "pin" | "build" | "remix" | "mention"
    from_actor_id: Mapped[str | None] = mapped_column(
        String, ForeignKey("actors.id"), nullable=True
    )
    object_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    read_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )

    __table_args__ = (
        Index("ix_notifications_recipient_created", "recipient_actor_id", "created_at"),
        Index("ix_notifications_recipient_unread", "recipient_actor_id", "read_at"),
    )


class CommentORM(Base):
    __tablename__ = "comments"

    id: Mapped[str] = mapped_column(String, primary_key=True)  # AP Note URI
    # AP-native: inReplyTo URI — can be any object (Model, Build, Collection, remote)
    object_uri: Mapped[str] = mapped_column(Text, nullable=False)
    object_type: Mapped[str] = mapped_column(String(20), nullable=False)  # model|build|collection|comment
    author_id: Mapped[str] = mapped_column(
        String, ForeignKey("actors.id"), nullable=False
    )
    content_html: Mapped[str] = mapped_column(Text, nullable=False)
    in_reply_to_comment_id: Mapped[str | None] = mapped_column(
        String, ForeignKey("comments.id"), nullable=True
    )
    published_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        Index("ix_comments_object_uri_published", "object_uri", "published_at"),
    )


class ExportJobORM(Base):
    __tablename__ = "export_jobs"

    id: Mapped[str] = mapped_column(String, primary_key=True)  # UUID
    actor_id: Mapped[str] = mapped_column(
        String, ForeignKey("actors.id", ondelete="CASCADE"), nullable=False
    )
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="pending")
    # "pending" | "processing" | "ready" | "downloaded" | "expired"
    download_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    __table_args__ = (Index("ix_export_jobs_actor_id", "actor_id"),)


class RelayORM(Base):
    __tablename__ = "relay_subscriptions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    relay_url: Mapped[str] = mapped_column(String(500), nullable=False, unique=True)
    status: Mapped[str] = mapped_column(String(20), nullable=False, default="pending")
    # "pending" | "active" | "rejected"
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())


class LikeORM(Base):
    """Persisted Like activity — enables accurate counts and unlike support."""

    __tablename__ = "likes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    actor_id: Mapped[str] = mapped_column(Text, nullable=False)  # no FK — can be remote
    object_uri: Mapped[str] = mapped_column(Text, nullable=False)  # liked object's AP URI
    activity_id: Mapped[str] = mapped_column(Text, nullable=False)  # AP Like activity URI
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("actor_id", "object_uri", name="uq_like_actor_object"),
        Index("ix_likes_object_uri", "object_uri"),
    )


class BookmarkORM(Base):
    """Private local-only bookmark. Never federated."""

    __tablename__ = "bookmarks"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    actor_id: Mapped[str] = mapped_column(Text, ForeignKey("actors.id", ondelete="CASCADE"), nullable=False)
    object_uri: Mapped[str] = mapped_column(Text, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("actor_id", "object_uri", name="uq_bookmark_actor_object"),
        Index("ix_bookmarks_actor_id", "actor_id"),
    )


class CollectionORM(Base):
    """A named, ordered list of models curated by an actor."""

    __tablename__ = "collections"

    id: Mapped[str] = mapped_column(String, primary_key=True)  # full AP URI (same pattern as ModelORM.id)
    owner_id: Mapped[str] = mapped_column(String, ForeignKey("actors.id", ondelete="CASCADE"))
    slug: Mapped[str] = mapped_column(String(80), nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False, default="")
    summary: Mapped[str] = mapped_column(Text, nullable=False, default="", server_default=text("''"))
    icon_cid: Mapped[str | None] = mapped_column(Text, nullable=True)  # IPFS CID for cover image
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), onupdate=func.now(), server_default=func.now()
    )

    __table_args__ = (
        UniqueConstraint("owner_id", "slug", name="uq_collection_owner_slug"),
        Index("ix_collections_owner_id", "owner_id"),
    )


class CollectionModelORM(Base):
    """An entry in a collection: a model at a specific position with an optional curator note."""

    __tablename__ = "collection_models"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    collection_id: Mapped[str] = mapped_column(
        String, ForeignKey("collections.id", ondelete="CASCADE")
    )
    model_id: Mapped[str] = mapped_column(String, ForeignKey("models.id", ondelete="CASCADE"))
    position: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0, server_default=text("0")
    )
    curator_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    added_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (
        UniqueConstraint("collection_id", "model_id", name="uq_collection_model"),
        Index("ix_collection_models_collection_id", "collection_id"),
    )
