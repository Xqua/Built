# 02 — Code Conventions

## Python version

Python 3.12+. Use all modern syntax: structural pattern matching, `type` aliases,
`tomllib`, `ExceptionGroup`, and any 3.12-specific stdlib additions. Never write
code that degrades to compatibility with earlier versions.

---

## Type hints

Full annotations on every function and method — all parameters and the return type.
No exceptions for `__init__` (return type is `None`), private helpers, or test
utilities.

**Union syntax:** `X | Y`, `X | None`. Never `Union[X, Y]`, never `Optional[X]`.

**Generic builtins:** `list[X]`, `dict[K, V]`, `tuple[X, Y]`, `set[X]`.
Never the capitalised aliases from `typing`.

**Permitted imports from `typing`:** `Annotated`, `TypeVar`, `Protocol`,
`runtime_checkable`, `overload`, `cast`, `TYPE_CHECKING`. Nothing else.
`Optional`, `List`, `Dict`, `Tuple`, `Union` are forbidden imports.

**`from __future__ import annotations`:** only when a forward reference is
unavoidable (e.g. a class referencing itself). Not a blanket header.

**`Annotated` for dependency aliases** — define typed aliases in `dependencies.py`,
import and reuse them in route signatures:

```python
from typing import Annotated
from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

DatabaseDep = Annotated[AsyncSession, Depends(get_db)]
```

**Route return types must match `response_model` exactly:**

```python
# ✅
@router.post("/models", response_model=ModelResponse, status_code=201)
async def create_model(body: ModelCreateRequest, db: DatabaseDep) -> ModelResponse:
    ...

# ❌ — return type does not match response_model
@router.post("/models", response_model=ModelResponse)
async def create_model(...) -> Model:  # ORM model ≠ Pydantic schema
    ...
```

---

## Formatting and linting

`ruff` handles formatting, import sorting, and linting. `mypy --strict` handles
type checking. Both run in CI; a failing check blocks merge.

Minimal `pyproject.toml` stubs:

```toml
[tool.ruff]
target-version = "py312"
line-length = 88

[tool.ruff.lint]
select = ["E", "F", "I", "UP", "B", "SIM", "ANN"]
ignore = ["ANN101", "ANN102"]  # self / cls

[tool.ruff.lint.isort]
known-first-party = ["built"]

[tool.mypy]
python_version = "3.12"
strict = true
plugins = ["pydantic.mypy"]
```

Run locally:

```
ruff format .
ruff check . --fix
mypy src/
```

---

## Async

All I/O is `async def` — database, HTTP, IPFS, filesystem. Synchronous I/O in a
route or service is a blocking bug.

**`time.sleep()` is forbidden.** Use `asyncio.sleep()`.

**Long-running background services** (federation delivery queue, IPFS pin monitor,
ActivityPub inbox processor) use `asyncio.create_task()` inside the FastAPI
lifespan context manager. Tasks are cancelled and awaited on shutdown:

```python
from contextlib import asynccontextmanager
from collections.abc import AsyncGenerator
import asyncio
from fastapi import FastAPI

@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncGenerator[None, None]:
    delivery_task = asyncio.create_task(delivery_service.run())
    inbox_task = asyncio.create_task(inbox_processor.run())

    yield

    delivery_task.cancel()
    inbox_task.cancel()
    await asyncio.gather(delivery_task, inbox_task, return_exceptions=True)

app = FastAPI(lifespan=lifespan)
```

**`asyncio.create_task()` must not be called inside route handlers.** Tasks
created there are orphaned on shutdown and bypass lifecycle management.

**`BackgroundTasks`** is for lightweight single-shot post-response work only —
sending a webhook ping, enqueueing a job ID. Not for infinite loops or anything
that owns a database session across multiple operations.

Background service loops open their own sessions inside the loop body:

```python
async def _process_batch(self) -> None:
    async with AsyncSessionLocal() as session:
        repo = ModelRepository(session)
        pending = await repo.get_pending(limit=50)
        # process ...
        await session.commit()
```

---

## Pydantic

Pydantic v2 throughout.

**Model config:** `model_config = ConfigDict(...)` on the class. Never a nested
`class Config`.

**Required fields:** `Field(...)` (ellipsis, no default) for any field that must
be present. `Field(default="")`, `Field(default=None)` on a semantically required
field are bugs — the model will instantiate silently with a broken value.

**Optional fields:** type annotation includes `None`, default is explicit:

```python
from pydantic import BaseModel, ConfigDict, Field

class ModelCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    title: str = Field(..., min_length=1, max_length=255)
    description: str | None = Field(default=None)
    license_spdx: str = Field(...)
```

---

## Configuration

`pydantic_settings.BaseSettings` for all runtime config. Required env vars use
`Field(...)` — a missing var raises `ValidationError` at startup, before the
application accepts any requests. `os.getenv()` with a default for secrets is
forbidden.

One singleton `settings` object, instantiated at module level. Import it; do not
re-instantiate.

```python
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict

class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        case_sensitive=False,
        extra="ignore",
    )

    # Required — raises ValidationError at boot if absent
    secret_key: str = Field(..., description="HMAC signing key for HTTP Signatures")
    database_url: str = Field(..., description="Async SQLAlchemy DSN")
    ipfs_api_url: str = Field(..., description="Kubo RPC API endpoint")
    instance_domain: str = Field(..., description="Public domain for this instance")

    # Optional feature flags
    smtp_host: str | None = Field(default=None, description="SMTP host for email (optional)")

    # Safe non-zero defaults
    http_timeout_seconds: int = Field(default=30)
    max_upload_bytes: int = Field(default=100 * 1024 * 1024)  # 100 MB

    @property
    def base_url(self) -> str:
        return f"https://{self.instance_domain}"

settings = Settings()
```

Callers guard optional config before use:

```python
if settings.smtp_host is not None:
    await mailer.send(...)
```

---

## Logging

**Loguru only.** `from loguru import logger`. Never `import logging` or
`logging.getLogger()` in application code. Never `print()`.

**Structured keyword arguments** for contextual fields. F-strings are for message
nouns that are inseparable from the message text; never for fields that should be
indexable:

```python
# ✅
logger.info("Model created", model_id=model.id, actor=actor_url)
logger.warning(
    "IPFS pin failed — model will not be replicated until resolved",
    model_id=model.id,
    cid=cid,
    error=str(e),
)

# ❌ — contextual data buried in free text
logger.info(f"Model {model.id} created by {actor_url}")
```

**Correlation ID** is bound per request by middleware via `logger.contextualize()`.
Do not set `correlation_id` manually in application code.

**Log level guide:**

| Level | When to use |
|:---|:---|
| `debug` | Dependency acquisition, health-check normal ops, verbose loop internals |
| `info` | Lifecycle events (startup, shutdown, service init), resource CRUD |
| `warning` | Non-fatal degraded state: federation delivery backoff, IPFS drift |
| `error` | Fatal startup failure (cannot reach database, IPFS unreachable at boot) |
| `exception` | Unhandled exceptions in background service loops — captures traceback |

`logger.exception()` in background loops, not `logger.error(str(e))`:

```python
except Exception:
    logger.exception("Delivery service loop error")
    await session.rollback()
```

---

## Comments

No comments explaining what code does. Only why: hidden constraints, non-obvious
invariants, external spec requirements, deliberate workarounds. Short, single-line.

```python
# ActivityPub requires the Digest header for POST even when the body is empty.
headers["Digest"] = f"SHA-256={digest}"

# ✅ — explains a non-obvious external constraint

# Build the request headers
headers = {}
# ❌ — describes what the next line does; delete it
```

---

## No unused imports, no dead code

Ruff (`F401`, `F811`) catches unused imports and redefined names. Treat these as
hard failures, not warnings. Dead code — unreachable branches, commented-out
blocks, functions that are never called — must be deleted, not left in place.
