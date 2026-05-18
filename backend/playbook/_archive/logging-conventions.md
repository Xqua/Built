# Rule: logging-conventions

## Rule
All logging must use `log` from `..core.logging` (Loguru), pass contextual data as keyword arguments rather than f-string interpolation, and apply the correct severity level; `print()` is forbidden in application code.

## Severity
MEDIUM

## Why
`LoggingMiddleware` binds a `correlation_id` UUID to every request via `log.contextualize()`. This only works if every log call goes through the same `log` instance from `core.logging`. Code that uses `logging.getLogger(__name__)` or `print()` bypasses the correlation ID entirely, making it impossible to trace a single request through the logs. Keyword arguments produce structured JSON fields in production log aggregators (SigNoz) — f-string-only messages produce unindexable free text that cannot be filtered or alerted on.

## Detect in Diff

- `import logging` followed by `logging.getLogger(` in any file under `src/` — must use `from ..core.logging import log`
- `print(` anywhere in `src/` (test files are exempt)
- `log.info(f"value={val}")` where `val` is a meaningful contextual field — should be `log.info("message", value=val)`
- `log.debug(` on a lifecycle event (startup, resource created/deleted) — debug is for dependency acquisition and health checks only
- `log.info(` on a non-fatal degraded-state event — should be `log.warning(`
- `log.warning(` on a fatal startup failure or unhandled exception — should be `log.error(` or `log.exception(`
- Missing `log.exception(` inside `except Exception` blocks in background service loops — `log.error(str(e))` does not capture the traceback

## Forbidden Patterns

```python
# ❌ HIGH — wrong logger; bypasses correlation ID binding
import logging
logger = logging.getLogger(__name__)
logger.info("Dataset created", extra={"dataset_id": dataset.id})

# ❌ HIGH — print in application code
print(f"Starting heartbeat service with interval {interval}s")

# ❌ MEDIUM — all context embedded in f-string; unindexable in aggregator
log.info(f"Entry {entry_id} processed in {elapsed:.2f}s by worker {worker_id}")

# ❌ MEDIUM — wrong level for lifecycle event
log.debug("Dataset created successfully")   # lifecycle → info
log.info("Retrying heartbeat after failure")  # degraded → warning
log.warning("Unhandled exception in dispatch cycle")  # fatal loop error → exception

# ❌ MEDIUM — error without traceback in background loop
except Exception as e:
    log.error(f"Dispatch cycle failed: {e}")  # traceback lost
```

## Correct Pattern

```python
# ✅ Always import from core.logging
from ..core.logging import log

# ✅ Structured keyword arguments for contextual data
log.info("Dataset created", dataset_id=dataset.id, organization_id=organization_id)
log.warning(
    "Retrying heartbeat",
    retry_delay_seconds=retry_delay,
    consecutive_failures=failure_count,
)

# ✅ F-string only when the variable is tightly part of the message noun
log.info(f"Starting {settings.app_name} v{settings.app_version}")

# ✅ Log level guide applied correctly
log.debug("Acquiring database session")                          # dependency acquisition
log.info("HeartbeatService started", interval_seconds=30)       # lifecycle event
log.info("Entry created", entry_id=entry.id)                    # resource CRUD
log.warning(                                                     # non-fatal degraded state
    "Meilisearch index drift: failed to index dataset. "
    "Keyword search will not work for this dataset until resolved.",
    dataset_id=dataset.id,
    error=str(e),
)
log.error("Fatal startup failure: cannot connect to database", error=str(e))  # fatal startup

# ✅ log.exception() in background service loops — captures full traceback
except Exception:
    log.exception(
        f"{self.__class__.__name__} dispatch cycle error",
    )
    await self._session.rollback()
```

## Log Level Reference

| Level | When to use |
|---|---|
| `debug` | Dependency acquisition, health endpoint normal ops, verbose loop internals |
| `info` | Lifecycle events (startup, shutdown, service init), resource CRUD (created, updated, deleted) |
| `warning` | Non-fatal drift (index out of sync), retry backoff, missing optional dev headers |
| `error` | Fatal startup failures (cannot connect to DB/MinIO), unhandled exceptions in request scope |
| `exception` | Unhandled exceptions in background service loops (captures traceback automatically) |

## Relation to Other Rules

- `log.exception()` in background services is part of the error-handling contract — see `error-handling`
- Correlation ID is injected by `LoggingMiddleware` — do not manually set `correlation_id` in application code
