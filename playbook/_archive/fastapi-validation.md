# Rule: fastapi-validation

## Rule

Every FastAPI endpoint that accepts a request body must declare a typed Pydantic model as the body parameter. Raw `Request` body access, untyped `dict` parameters, and optional validation are forbidden on data-mutating endpoints.

## Severity

CRITICAL. This service is the data sovereignty boundary — unvalidated input directly corrupts or leaks client data.

## Why

The data-cluster API runs on client infrastructure and is called by platform workers over mTLS. An unvalidated endpoint can accept malformed data that corrupts the manifest structure, breaks downstream processing, or allows tenant data leakage.

## Detect in Diff

Flag the following in changed lines inside `src/domains/*/router.py` or any FastAPI route:

- `await request.body()` or `await request.json()` without a Pydantic model
- Route function parameter typed as `dict` for request body
- Route function with no body parameter but accessing request data directly
- `Optional[SomeModel] = None` as the body parameter on a POST/PUT endpoint — body should be required
- Missing `x-organization-id` header extraction in routes that query or mutate data
- Any DB query without `.where(Model.organization_id == organization_id)` scope

## Forbidden Patterns

```python
# ❌ CRITICAL — raw body, no validation
@router.post("/entries")
async def create_entry(request: Request):
    body = await request.json()  # any shape, any type
    entry_data = body.get("data")
    await entry_service.create(entry_data)

# ❌ CRITICAL — dict parameter
@router.post("/datasets")
async def create_dataset(body: dict, db: AsyncSession = Depends(get_db)):
    name = body.get("name")  # could be None, int, list

# ❌ HIGH — missing org scope
async def get_entries(db: AsyncSession = Depends(get_db)):
    return await db.execute(select(Entry))  # returns ALL tenants' entries
```

## Correct Pattern

```python
# ✅ Pydantic model for all body inputs
from pydantic import BaseModel, Field

class CreateEntryRequest(BaseModel):
    dataset_id: UUID
    file_name: str = Field(..., min_length=1, max_length=500)
    content_type: str = Field(..., pattern=r'^[a-z]+/[a-z0-9\-+.]+$')
    size_bytes: int = Field(..., ge=0, le=10_000_000_000)

@router.post("/entries", response_model=EntryResponse)
async def create_entry(
    body: CreateEntryRequest,  # FastAPI validates automatically
    organization_id: str = Header(..., alias="x-organization-id"),
    db: AsyncSession = Depends(get_db),
):
    # body is fully typed and validated before this line executes
    return await entry_service.create(body, organization_id, db)

# ✅ Always scope queries by organization
entries = await db.execute(
    select(Entry).where(Entry.organization_id == organization_id)
)
```

## Relation to Other Rules

- Startup config validation: use `pydantic_settings.BaseSettings` — see `config-secrets`
- Tenant isolation is always enforced via `organization_id` — see `tenant-isolation`
