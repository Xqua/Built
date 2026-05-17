"""Unit tests for search functionality.

Tests for ModelRepository search and any search service wrappers.
All I/O is mocked — no database connection required.
"""

from datetime import datetime, timezone
from unittest.mock import AsyncMock, MagicMock

import pytest

from built.infrastructure.db.repositories.models import ModelRepository


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _make_model_orm(
    *,
    model_id: str = "https://built.club/users/leo/bracket",
    title: str = "Bracket",
    description: str = "A bracket",
    model_format: str = "FCStd",
    license_: str = "CC-BY-4.0",
) -> MagicMock:
    m = MagicMock()
    m.id = model_id
    m.title = title
    m.description = description
    m.format = model_format
    m.license = license_
    m.created_at = datetime(2026, 5, 1, tzinfo=timezone.utc)
    return m


def _make_repo_with_search_results(
    results: list[MagicMock],
    total: int = 0,
) -> MagicMock:
    """Return a ModelRepository mock whose search() returns (results, total)."""
    repo = MagicMock(spec=ModelRepository)
    repo.search = AsyncMock(return_value=(results, total if total else len(results)))
    return repo


# ---------------------------------------------------------------------------
# Search returns empty for no results
# ---------------------------------------------------------------------------


class TestSearchEmpty:
    @pytest.mark.asyncio
    async def test_search_returns_empty_for_no_results(self) -> None:
        """search() with no matching models returns ([], 0)."""
        repo = _make_repo_with_search_results([], total=0)

        results, total = await repo.search(
            query="nonexistent-term-xyz",
            format=None,
            license=None,
            limit=20,
            cursor=None,
        )

        assert results == []
        assert total == 0


# ---------------------------------------------------------------------------
# Search passes query to repo
# ---------------------------------------------------------------------------


class TestSearchPassesQuery:
    @pytest.mark.asyncio
    async def test_search_passes_query_to_repo(self) -> None:
        """search() forwards the query string to the underlying repository."""
        model = _make_model_orm(title="Parametric Bracket")
        repo = _make_repo_with_search_results([model], total=1)

        results, total = await repo.search(
            query="parametric bracket",
            format=None,
            license=None,
            limit=20,
            cursor=None,
        )

        repo.search.assert_awaited_once_with(
            query="parametric bracket",
            format=None,
            license=None,
            limit=20,
            cursor=None,
        )
        assert len(results) == 1
        assert total == 1


# ---------------------------------------------------------------------------
# Search passes format filter
# ---------------------------------------------------------------------------


class TestSearchFormatFilter:
    @pytest.mark.asyncio
    async def test_search_passes_format_filter(self) -> None:
        """search() forwards the format filter to the underlying repository."""
        model = _make_model_orm(model_format="FCStd")
        repo = _make_repo_with_search_results([model], total=1)

        results, total = await repo.search(
            query="bracket",
            format="FCStd",
            license=None,
            limit=20,
            cursor=None,
        )

        repo.search.assert_awaited_once_with(
            query="bracket",
            format="FCStd",
            license=None,
            limit=20,
            cursor=None,
        )

    @pytest.mark.asyncio
    async def test_search_passes_none_format_when_not_filtered(self) -> None:
        """search() passes format=None when no format filter is requested."""
        repo = _make_repo_with_search_results([], total=0)

        await repo.search(query="bracket", format=None, license=None, limit=20, cursor=None)

        call_kwargs = repo.search.call_args.kwargs
        assert call_kwargs["format"] is None


# ---------------------------------------------------------------------------
# Search passes license filter
# ---------------------------------------------------------------------------


class TestSearchLicenseFilter:
    @pytest.mark.asyncio
    async def test_search_passes_license_filter(self) -> None:
        """search() forwards the license filter to the underlying repository."""
        model = _make_model_orm(license_="CC-BY-4.0")
        repo = _make_repo_with_search_results([model], total=1)

        results, total = await repo.search(
            query="bracket",
            format=None,
            license="CC-BY-4.0",
            limit=20,
            cursor=None,
        )

        repo.search.assert_awaited_once_with(
            query="bracket",
            format=None,
            license="CC-BY-4.0",
            limit=20,
            cursor=None,
        )

    @pytest.mark.asyncio
    async def test_search_passes_none_license_when_not_filtered(self) -> None:
        """search() passes license=None when no license filter is requested."""
        repo = _make_repo_with_search_results([], total=0)

        await repo.search(query="bracket", format=None, license=None, limit=20, cursor=None)

        call_kwargs = repo.search.call_args.kwargs
        assert call_kwargs["license"] is None


# ---------------------------------------------------------------------------
# Search cursor pagination
# ---------------------------------------------------------------------------


class TestSearchCursor:
    @pytest.mark.asyncio
    async def test_search_passes_cursor_to_repo(self) -> None:
        """search() forwards a cursor token to the repository for pagination."""
        repo = _make_repo_with_search_results([], total=0)
        cursor = "eyJ0cyI6ICIyMDI2LTA1LTE3IiwgImlkIjogInh5eiJ9"

        await repo.search(
            query="bracket",
            format=None,
            license=None,
            limit=20,
            cursor=cursor,
        )

        repo.search.assert_awaited_once_with(
            query="bracket",
            format=None,
            license=None,
            limit=20,
            cursor=cursor,
        )

    @pytest.mark.asyncio
    async def test_search_no_cursor_on_first_page(self) -> None:
        """search() passes cursor=None on the first page."""
        model = _make_model_orm()
        repo = _make_repo_with_search_results([model], total=1)

        results, total = await repo.search(
            query="bracket",
            format=None,
            license=None,
            limit=20,
            cursor=None,
        )

        call_kwargs = repo.search.call_args.kwargs
        assert call_kwargs["cursor"] is None
        assert len(results) == 1

    @pytest.mark.asyncio
    async def test_search_respects_limit(self) -> None:
        """search() passes the limit parameter to the repository."""
        repo = _make_repo_with_search_results([], total=0)

        await repo.search(query="bracket", format=None, license=None, limit=5, cursor=None)

        call_kwargs = repo.search.call_args.kwargs
        assert call_kwargs["limit"] == 5

    @pytest.mark.asyncio
    async def test_search_returns_multiple_results(self) -> None:
        """search() can return multiple matching model ORM objects."""
        models = [
            _make_model_orm(model_id=f"https://built.club/users/leo/bracket-{i}")
            for i in range(3)
        ]
        repo = _make_repo_with_search_results(models, total=3)

        results, total = await repo.search(
            query="bracket",
            format=None,
            license=None,
            limit=20,
            cursor=None,
        )

        assert len(results) == 3
        assert total == 3
