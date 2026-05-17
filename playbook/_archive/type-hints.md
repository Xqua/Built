# Rule: type-hints

## Rule
All function signatures must carry full type annotations; use Python 3.10+ union syntax (`X | Y`) everywhere, never `Optional[X]`; use lowercase built-in generics (`list`, `dict`, `tuple`), never `List`, `Dict`, `Tuple` from `typing`.

## Severity
MEDIUM

## Why
The data-cluster runs MyPy in strict mode as part of CI. An unannotated or incorrectly-annotated function silently disables type checking for every call site that depends on its return value. `Optional[X]` and `List[X]` are deprecated aliases that import from `typing` — they add noise, require an extra import, and signal unfamiliarity with the project's Python version target (3.11). Inconsistent annotation style accumulates as technical debt across a codebase where every type error caught at check time is a runtime error avoided in production.

## Detect in Diff

- `Optional[` anywhere in `src/` — replace with `X | None`
- `Union[` anywhere in `src/` — replace with `X | Y`
- `List[`, `Dict[`, `Tuple[`, `Set[` from `typing` — replace with lowercase builtins
- `from typing import Optional`, `from typing import List`, `from typing import Dict` — flag imports
- Method or function with no return type annotation (`: ->` missing)
- Method or function parameter with no type annotation
- Route handler whose return type annotation does not match `response_model`

## Forbidden Patterns

```python
# ❌ MEDIUM — deprecated Optional alias
from typing import Optional, List, Dict, Union

async def get_entries(
    dataset_id: int,
    status: Optional[str] = None,    # use str | None
) -> List[Entry]:                     # use list[Entry]
    ...

# ❌ MEDIUM — Union instead of | syntax
def parse_result(value: Union[str, int, None]) -> Dict[str, Any]:  # use str | int | None, dict
    ...

# ❌ HIGH — missing return annotation; MyPy cannot check callers
async def create_dataset(body: DatasetCreateRequest, db: AsyncSession):
    dataset = Dataset(name=body.name)
    await db.flush()
    return dataset  # caller infers Any — type safety lost downstream

# ❌ MEDIUM — unannotated parameter
async def get_by_id(self, entry_id) -> Entry | None:  # entry_id has no type
    ...

# ❌ MEDIUM — route return type doesn't match response_model
@router.post("/datasets", response_model=DatasetResponse)
async def create_dataset(...) -> Dataset:  # Dataset ≠ DatasetResponse
    ...
```

## Correct Pattern

```python
# ✅ Python 3.10+ syntax throughout
from __future__ import annotations  # only if needed for forward references

async def get_entries(
    dataset_id: int,
    limit: int = 100,
    offset: int = 0,
    status: str | None = None,
) -> tuple[list[Entry], int]:
    """Get entries for a dataset with pagination."""
    ...

# ✅ Lowercase builtins for generics
async def batch_get(self, ids: list[int]) -> dict[int, Entry]:
    ...

# ✅ Annotated for dependency injection type aliases (defined in dependencies.py)
from typing import Annotated
from fastapi import Depends

DatabaseDep = Annotated[AsyncSession, Depends(get_database)]
UserContextDep = Annotated[UserContext, Depends(extract_user_context)]

# ✅ Route return type matches response_model exactly
@router.post("/datasets", response_model=Dataset, status_code=status.HTTP_201_CREATED)
async def create_dataset(
    body: DatasetCreateRequest,
    db: DatabaseDep,
) -> Dataset:
    ...

# ✅ ORM model aliased to avoid name collision with Pydantic schema
from ...core.models.entry import Entry as EntryModel
from ...schemas.entry import Entry

async def get_by_id(self, entry_id: int) -> EntryModel | None:
    ...
```

## Relation to Other Rules

- `Annotated` for `Depends()` parameters is required — see `layer-architecture`
- Return type on route handlers must match `response_model` — checked here and in `fastapi-validation`
