# Rule: error-handling

## Rule
Every exception path must log structured context and either raise an appropriate exception or explicitly continue with a logged warning; silent swallowing of exceptions is forbidden.

## Severity
CRITICAL

## Why
The data-cluster is the only runtime boundary between the platform workers and client data. A swallowed exception means corrupt state that is indistinguishable from success. Debugging silent failures in production costs hours and can cause data loss without any audit trail.

## Detect in Diff

- `except Exception: pass` — bare pass with no log or raise
- `except Exception as e: return None` — hiding the error as a falsy return
- `except Exception as e: log.warning(...)` without re-raising, inside a data-mutating path (create/update/delete routes or services)
- Broad `except Exception` block that catches `HTTPException` without re-raising it first
- `except Exception as e: log.error(...)` in a background service loop without `await session.rollback()`
- Missing `from e` on `raise HTTPException(...)` inside an `except` clause (breaks exception chain)

## Forbidden Patterns

```python
# ❌ CRITICAL — silent swallow
try:
    await entry_service.process(entry_id)
except Exception:
    pass  # caller has no idea this failed

# ❌ CRITICAL — hiding failure as None return in a data path
async def get_entry(entry_id: int) -> Entry | None:
    try:
        return await entry_repo.get_by_id(entry_id)
    except Exception:
        return None  # caller cannot distinguish "not found" from "DB error"

# ❌ HIGH — broad catch swallows HTTPException before it reaches FastAPI
@router.post("/entries")
async def create_entry(body: EntryCreateRequest, db: AsyncSession = Depends(get_db)):
    try:
        return await entry_service.create(body, db)
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e)) from e
        # HTTPException thrown by entry_service is caught here and replaced

# ❌ HIGH — background service eats error without rollback
async def _dispatch_cycle(self) -> None:
    try:
        await self._process_queue()
    except Exception as e:
        log.error(f"Dispatch failed: {e}")
        # DB transaction left open/dirty — next iteration corrupt
```

## Correct Pattern

```python
# ✅ Route: re-raise HTTPException first, then handle specifics, broad catch last
@router.post("/entries", response_model=Entry, status_code=status.HTTP_201_CREATED)
async def create_entry(
    body: EntryCreateRequest,
    db: AsyncSession = Depends(get_db),
) -> Entry:
    try:
        return await entry_service.create(body, db)
    except HTTPException:
        raise  # let FastAPI handle it unchanged
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        ) from e
    except Exception as e:
        log.error("Unexpected error creating entry", entry_data=body.model_dump(), error=str(e))
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Internal error",
        ) from e

# ✅ Non-fatal secondary system (Meilisearch, Qdrant index): log warning, continue
try:
    await meilisearch_client.index_dataset(dataset)
except Exception as e:
    log.warning(
        "Meilisearch index drift: failed to index dataset. "
        "Keyword search will not work for this dataset until resolved.",
        dataset_id=dataset.id,
        error=str(e),
    )
    # continue — keyword search degraded, data integrity not affected

# ✅ Background service: log.exception() captures traceback, always rollback
async def _dispatch_cycle(self) -> None:
    try:
        await self._process_queue()
    except Exception:
        log.exception(f"{self.__class__.__name__} dispatch cycle error")
        await self._session.rollback()
```

## Relation to Other Rules

- Log levels are defined in `logging-conventions` — use `log.error` for fatal paths, `log.warning` for degraded-but-continuing paths
- Services raise `ValueError` for semantic errors; routers convert these to `HTTPException` — never raise `HTTPException` inside a service
