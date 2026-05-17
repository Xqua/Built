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
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), onupdate=func.now(), server_default=func.now()
    )

    __table_args__ = (
        UniqueConstraint("username", "domain", name="uq_actors_username_domain"),
        Index("ix_actors_username_domain", "username", "domain"),
    )


class FollowORM(Base):
    __tablename__ = "follows"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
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
    photo_cid: Mapped[str | None] = mapped_column(String(100), nullable=True)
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

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    actor_id: Mapped[str] = mapped_column(String, ForeignKey("actors.id", ondelete="CASCADE"))
    model_version_id: Mapped[str] = mapped_column(
        String, ForeignKey("model_versions.id", ondelete="CASCADE")
    )
    activity_id: Mapped[str] = mapped_column(String(500), nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (UniqueConstraint("actor_id", "model_version_id", name="uq_pin"),)


class MirrorORM(Base):
    """A remote instance has announced it holds a replica of a CID."""

    __tablename__ = "mirrors"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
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

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    model_id: Mapped[str] = mapped_column(String, ForeignKey("models.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(String(50), nullable=False)

    __table_args__ = (
        UniqueConstraint("model_id", "name", name="uq_tag"),
        Index("ix_tags_name", "name"),
    )


class DeliveryQueueORM(Base):
    __tablename__ = "delivery_queue"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    activity_json: Mapped[str] = mapped_column(Text, nullable=False)  # full AP JSON
    target_inbox: Mapped[str] = mapped_column(String(500), nullable=False)  # remote inbox URL
    actor_id: Mapped[str] = mapped_column(String, nullable=False)  # sending actor
    private_key_pem: Mapped[str] = mapped_column(Text, nullable=False)  # sender's key
    key_id: Mapped[str] = mapped_column(String(500), nullable=False)  # e.g. .../users/leo#main-key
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

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    blocker_id: Mapped[str] = mapped_column(String, ForeignKey("actors.id", ondelete="CASCADE"))
    blocked_id: Mapped[str] = mapped_column(String, nullable=False)  # can be remote (no FK)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())

    __table_args__ = (UniqueConstraint("blocker_id", "blocked_id", name="uq_block"),)


class DefederationORM(Base):
    """Instance-level defederation (admin blocks a domain)."""

    __tablename__ = "defederations"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    domain: Mapped[str] = mapped_column(String(255), nullable=False, unique=True)
    reason: Mapped[str | None] = mapped_column(Text, nullable=True)
    added_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
