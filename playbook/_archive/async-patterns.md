# Rule: async-patterns

## Rule
All I/O operations must be `async def`; `time.sleep()` is forbidden anywhere in the codebase; background services use `asyncio.create_task()` inside the lifespan, and lightweight single-shot work uses `BackgroundTasks`.

## Severity
HIGH

## Why
`time.sleep()` blocks the entire asyncio event loop for its duration, starving every concurrent request. A single misplaced `time.sleep(1)` in a service loop running every 30 seconds means the API is completely unresponsive for 1 second every 30 seconds under load. The data-cluster runs on client infrastructure with no redundancy; a blocked event loop means no heartbeats, no webhook delivery, and no API responses simultaneously.

## Detect in Diff

- `import time` followed by `time.sleep(` anywhere in `src/`
- `def ` (synchronous def) on a method that calls `await` inside it — means a coroutine was accidentally made sync
- `def ` on any method under `src/repositories/` or `src/services/` that touches DB, storage, or HTTP (all I/O must be async)
- `BackgroundTasks.add_task(long_running_service_loop)` — background tasks are for short single calls, not infinite loops
- `asyncio.create_task()` called outside the lifespan context (in route handlers or service `__init__`) — creates orphaned tasks that bypass graceful shutdown
- `asyncio.get_event_loop().run_until_complete(` in application code — forces sync execution of async code

## Forbidden Patterns

```python
# ❌ CRITICAL — blocks event loop; all concurrent requests stall
import time

async def _heartbeat_loop(self) -> None:
    while True:
        await self._send_heartbeat()
        time.sleep(30)  # blocks the entire event loop for 30 seconds

# ❌ HIGH — synchronous method doing async I/O (runtime error or missed await)
def get_entry(self, entry_id: int) -> Entry | None:
    result = self.session.execute(  # sync call on an async session — will raise
        select(Entry).where(Entry.id == entry_id)
    )
    return result.scalar_one_or_none()

# ❌ HIGH — BackgroundTasks used for a long-running service
@router.post("/start-sync")
async def start_sync(background_tasks: BackgroundTasks):
    background_tasks.add_task(webhook_sync_service.run_forever)
    # BackgroundTasks runs after response — but run_forever never returns,
    # the response is never sent, and the task outlives its scope

# ❌ MEDIUM — create_task in route handler; orphaned on shutdown
@router.post("/entries")
async def create_entry(body: EntryCreateRequest, ...):
    entry = await entry_service.create(body)
    asyncio.create_task(notify_backend(entry))  # no lifecycle management
    return entry
```

## Correct Pattern

```python
# ✅ asyncio.sleep() in service loops
async def _heartbeat_loop(self) -> None:
    while True:
        try:
            await self._send_heartbeat()
        except Exception:
            log.exception("HeartbeatService loop error")

        await asyncio.sleep(self._interval_seconds)

# ✅ All I/O methods are async def
async def get_entry(self, entry_id: int) -> Entry | None:
    """Get entry by ID."""
    result = await self.session.execute(
        select(Entry).where(Entry.id == entry_id)
    )

    return result.scalar_one_or_none()

# ✅ Long-running background services started in lifespan with create_task
@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    heartbeat_service = HeartbeatService(settings)
    webhook_service = WebhookSyncService(settings)

    heartbeat_task = asyncio.create_task(heartbeat_service.run())
    webhook_task = asyncio.create_task(webhook_service.run())

    yield

    heartbeat_task.cancel()
    webhook_task.cancel()
    await asyncio.gather(heartbeat_task, webhook_task, return_exceptions=True)

# ✅ BackgroundTasks for lightweight single-call work after response
@router.post("/entries/{entry_id}/trigger-pipeline")
async def trigger_pipeline(
    entry_id: int,
    background_tasks: BackgroundTasks,
    entry_service: EntryService = Depends(get_entry_service),
) -> dict[str, str]:
    entry = await entry_service.get_or_raise(entry_id)
    background_tasks.add_task(entry_service.enqueue_pipeline_job, entry.id)

    return {"status": "queued"}

# ✅ Services that need their own DB session open it explicitly in the loop body
async def _process_batch(self) -> None:
    async with AsyncSessionLocal() as session:
        repo = EntryRepository(session)
        pending = await repo.get_pending(limit=50)
        # process...
        await session.commit()
```

## Relation to Other Rules

- Background service errors must use `log.exception()` and rollback — see `error-handling`
- Services that open their own sessions inside loop bodies must never receive a session from a route handler — see `layer-architecture`
