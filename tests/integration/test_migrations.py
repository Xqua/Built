"""Integration tests — Alembic migration correctness.

These tests verify that the full Alembic migration chain applies cleanly
from a blank schema and results in the expected database structure.

The ``engine`` session fixture already runs ``alembic upgrade head`` once
before any test in the integration session executes.  These tests assert
on the observable result: table presence, column presence, and index
presence.  They do not re-run migrations — that would be redundant and
would require a second blank database.
"""

import pytest
from sqlalchemy import inspect, text


@pytest.mark.integration
async def test_all_expected_tables_exist(engine):
    """Every table defined across migrations 0001–0003 is present."""
    async with engine.connect() as conn:
        tables = await conn.run_sync(lambda c: inspect(c).get_table_names())

    expected = {
        "actors",
        "follows",
        "models",
        "model_versions",
        "builds",
        "pins",
        "mirrors",
        "inbox_items",
        "tags",
        "delivery_queue",
        "blocks",
        "defederations",
    }
    missing = expected - set(tables)
    assert not missing, f"Missing tables after alembic upgrade head: {missing}"


@pytest.mark.integration
async def test_actors_table_columns(engine):
    """actors table has all required columns from migration 0001."""
    async with engine.connect() as conn:
        columns = await conn.run_sync(
            lambda c: {col["name"] for col in inspect(c).get_columns("actors")}
        )

    required = {
        "id",
        "username",
        "domain",
        "display_name",
        "bio",
        "inbox_url",
        "outbox_url",
        "followers_url",
        "following_url",
        "public_key_pem",
        "private_key_pem",
        "is_local",
        "password_hash",
        "avatar_url",
        "created_at",
        "updated_at",
    }
    assert required.issubset(columns), f"Missing columns in actors: {required - columns}"


@pytest.mark.integration
async def test_models_table_has_deleted_at_column(engine):
    """deleted_at column is present on models table (added by migration 0003)."""
    async with engine.connect() as conn:
        columns = await conn.run_sync(
            lambda c: {col["name"] for col in inspect(c).get_columns("models")}
        )
    assert "deleted_at" in columns, "deleted_at column missing from models table"


@pytest.mark.integration
async def test_delivery_queue_table_columns(engine):
    """delivery_queue table has all required columns from migration 0002."""
    async with engine.connect() as conn:
        columns = await conn.run_sync(
            lambda c: {col["name"] for col in inspect(c).get_columns("delivery_queue")}
        )

    required = {
        "id",
        "activity_json",
        "target_inbox",
        "actor_id",
        "private_key_pem",
        "key_id",
        "attempts",
        "last_attempt_at",
        "next_attempt_at",
        "succeeded",
        "failed",
        "created_at",
    }
    assert required.issubset(columns), (
        f"Missing columns in delivery_queue: {required - columns}"
    )


@pytest.mark.integration
async def test_moderation_tables_exist(engine):
    """blocks and defederations tables are present (migration 0003)."""
    async with engine.connect() as conn:
        tables = await conn.run_sync(lambda c: inspect(c).get_table_names())

    assert "blocks" in tables, "blocks table missing"
    assert "defederations" in tables, "defederations table missing"


@pytest.mark.integration
async def test_fts_index_exists_on_models(engine):
    """GIN full-text search index ix_models_fts is present on the models table."""
    async with engine.connect() as conn:
        indexes = await conn.run_sync(
            lambda c: [idx["name"] for idx in inspect(c).get_indexes("models")]
        )

    assert "ix_models_fts" in indexes, (
        f"ix_models_fts index missing from models table; found: {indexes}"
    )


@pytest.mark.integration
async def test_unique_constraint_actors_username_domain(engine):
    """uq_actors_username_domain unique constraint is present on actors."""
    async with engine.connect() as conn:
        constraints = await conn.run_sync(
            lambda c: [uc["name"] for uc in inspect(c).get_unique_constraints("actors")]
        )
    assert "uq_actors_username_domain" in constraints, (
        f"Unique constraint missing; found: {constraints}"
    )


@pytest.mark.integration
async def test_migrations_idempotent(db_url, settings_obj):
    """Running alembic upgrade head a second time on an already-migrated DB is a no-op.

    Alembic tracks the applied revision in the alembic_version table and skips
    migrations that have already been applied.  This test confirms no error is
    raised when upgrade is called twice.
    """
    import concurrent.futures

    from alembic import command
    from alembic.config import Config

    sync_url = db_url.replace("postgresql+asyncpg://", "postgresql://", 1)
    alembic_cfg = Config("alembic.ini")
    alembic_cfg.set_main_option("sqlalchemy.url", sync_url)
    alembic_cfg.set_main_option("script_location", "src/built/infrastructure/db/migrations")

    # Run in a thread: env.py calls asyncio.run() internally, which fails when
    # called from a running event loop (this is an async test).
    with concurrent.futures.ThreadPoolExecutor(max_workers=1) as executor:
        future = executor.submit(command.upgrade, alembic_cfg, "head")
        future.result()  # Should not raise — already at head.


@pytest.mark.integration
async def test_alembic_version_table_shows_latest_revision(engine):
    """The alembic_version table records the latest migration revision."""
    async with engine.connect() as conn:
        result = await conn.execute(text("SELECT version_num FROM alembic_version"))
        row = result.fetchone()

    assert row is not None, "alembic_version table is empty"
    # The latest revision in this project is 0003.
    assert row[0] == "0003", f"Expected revision 0003, got {row[0]}"
