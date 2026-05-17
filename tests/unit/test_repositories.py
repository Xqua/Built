"""Unit tests for repository cursor pagination, FTS query building, and key lookups.

These tests mock the SQLAlchemy AsyncSession — no database connection required.
"""

import base64
from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from built.infrastructure.db.repositories.actors import (
    ActorRepository,
    _decode_cursor,
    _encode_cursor,
)
from built.infrastructure.db.repositories.inbox import InboxRepository
from built.infrastructure.db.repositories.models import ModelRepository


# ---------------------------------------------------------------------------
# Cursor encode / decode
# ---------------------------------------------------------------------------


class TestCursorEncoding:
    def test_encode_decode_roundtrip(self) -> None:
        ts = datetime(2026, 5, 17, 12, 0, 0, tzinfo=timezone.utc)
        row_id = "https://built.club/users/leo/parametric-bracket"
        token = _encode_cursor(ts, row_id)

        assert isinstance(token, str)
        # Must be valid base64url (no padding issues).
        decoded_ts, decoded_id = _decode_cursor(token)

        assert decoded_ts == ts
        assert decoded_id == row_id

    def test_encode_produces_urlsafe_base64(self) -> None:
        ts = datetime(2026, 1, 1, tzinfo=timezone.utc)
        token = _encode_cursor(ts, "some/id+with=special")
        # base64url must not contain '+' or '/' (standard base64 chars).
        assert "+" not in token
        assert "/" not in token

    def test_decode_cursor_from_model_repository(self) -> None:
        """models.py also exposes _encode_cursor / _decode_cursor — verify they share semantics."""
        from built.infrastructure.db.repositories.models import (
            _decode_cursor as m_decode,
            _encode_cursor as m_encode,
        )

        ts = datetime(2025, 12, 31, 23, 59, 59, tzinfo=timezone.utc)
        row_id = "https://a.example/obj/42"
        token = m_encode(ts, row_id)
        rt_ts, rt_id = m_decode(token)
        assert rt_ts == ts
        assert rt_id == row_id

    def test_cursor_is_reversible_with_pipe_in_id(self) -> None:
        """The pipe delimiter must not corrupt IDs that contain pipe characters."""
        ts = datetime(2026, 3, 10, tzinfo=timezone.utc)
        # Use split("|", 1) so only the first pipe separates ts from id.
        row_id = "weird|id|with|pipes"
        token = _encode_cursor(ts, row_id)
        decoded_ts, decoded_id = _decode_cursor(token)
        assert decoded_id == row_id


# ---------------------------------------------------------------------------
# get_next_version_number
# ---------------------------------------------------------------------------


class TestGetNextVersionNumber:
    def _make_repo(self, scalar_return: int | None) -> ModelRepository:
        session = AsyncMock()
        result_mock = MagicMock()
        result_mock.scalar_one_or_none.return_value = scalar_return
        session.execute = AsyncMock(return_value=result_mock)
        return ModelRepository(session)

    @pytest.mark.asyncio
    async def test_returns_1_for_new_model(self) -> None:
        repo = self._make_repo(None)
        version = await repo.get_next_version_number("https://built.club/users/leo/new-model")
        assert version == 1

    @pytest.mark.asyncio
    async def test_returns_n_plus_1_for_existing_model(self) -> None:
        repo = self._make_repo(3)
        version = await repo.get_next_version_number("https://built.club/users/leo/existing")
        assert version == 4

    @pytest.mark.asyncio
    async def test_returns_2_when_one_version_exists(self) -> None:
        repo = self._make_repo(1)
        version = await repo.get_next_version_number("https://built.club/users/leo/model")
        assert version == 2


# ---------------------------------------------------------------------------
# FTS query building in ModelRepository.search
# ---------------------------------------------------------------------------


class TestModelRepositorySearch:
    def _make_repo_with_results(
        self, models: list[object], total: int
    ) -> ModelRepository:
        session = AsyncMock()

        # search() calls execute() twice: once for results, once for count.
        results_mock = MagicMock()
        results_mock.scalars.return_value.all.return_value = models

        count_mock = MagicMock()
        count_mock.scalar_one.return_value = total

        session.execute = AsyncMock(side_effect=[results_mock, count_mock])
        return ModelRepository(session)

    @pytest.mark.asyncio
    async def test_search_returns_results_and_total(self) -> None:
        fake_model = MagicMock()
        repo = self._make_repo_with_results([fake_model], 1)
        results, total = await repo.search(
            query="bracket", format=None, license=None, limit=20, cursor=None
        )
        assert total == 1
        assert results == [fake_model]

    @pytest.mark.asyncio
    async def test_search_empty_results(self) -> None:
        repo = self._make_repo_with_results([], 0)
        results, total = await repo.search(
            query="nonexistent xyz", format=None, license=None, limit=20, cursor=None
        )
        assert total == 0
        assert results == []

    @pytest.mark.asyncio
    async def test_search_calls_execute_twice(self) -> None:
        """Verify search issues both a data query and a count query."""
        repo = self._make_repo_with_results([], 0)
        await repo.search(query="test", format=None, license=None, limit=10, cursor=None)
        assert repo.session.execute.call_count == 2

    @pytest.mark.asyncio
    async def test_search_with_cursor_calls_execute(self) -> None:
        """Cursor path must still call execute (no short-circuit on cursor presence)."""
        ts = datetime(2026, 5, 1, tzinfo=timezone.utc)
        cursor = _encode_cursor(ts, "https://built.club/users/leo/m")

        repo = self._make_repo_with_results([], 0)
        await repo.search(
            query="gridfinity", format="FCStd", license="CC-BY-4.0", limit=5, cursor=cursor
        )
        assert repo.session.execute.call_count == 2


# ---------------------------------------------------------------------------
# InboxRepository.get_by_activity_id
# ---------------------------------------------------------------------------


class TestInboxRepository:
    def _make_repo(self, orm_return: object | None) -> InboxRepository:
        session = AsyncMock()
        result_mock = MagicMock()
        result_mock.scalar_one_or_none.return_value = orm_return
        session.execute = AsyncMock(return_value=result_mock)
        return InboxRepository(session)

    @pytest.mark.asyncio
    async def test_returns_none_for_unknown_activity(self) -> None:
        repo = self._make_repo(None)
        item = await repo.get_by_activity_id("https://unknown.example/activities/999")
        assert item is None

    @pytest.mark.asyncio
    async def test_returns_item_when_found(self) -> None:
        fake_item = MagicMock()
        repo = self._make_repo(fake_item)
        item = await repo.get_by_activity_id("https://built.club/activities/1")
        assert item is fake_item

    @pytest.mark.asyncio
    async def test_mark_processed_does_not_flush_when_not_found(self) -> None:
        repo = self._make_repo(None)
        await repo.mark_processed("https://unknown.example/activities/404")
        # flush should not have been called since there's nothing to update.
        repo.session.flush.assert_not_called()

    @pytest.mark.asyncio
    async def test_mark_processed_flushes_when_found(self) -> None:
        fake_item = MagicMock()
        fake_item.processed = False
        repo = self._make_repo(fake_item)
        await repo.mark_processed("https://built.club/activities/1")
        assert fake_item.processed is True
        repo.session.flush.assert_awaited_once()
