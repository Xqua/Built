# Rule: repository-commit-discipline

## Rule
Repositories call `flush()` and `refresh()` to stage and hydrate ORM objects; only routers call `commit()` to finalize the transaction.

## Severity
HIGH

## Why
When a repository calls `commit()`, it permanently writes changes before the router has had a chance to validate the full request, run hooks, or decide whether to roll back. A commit inside a repository means partial writes on route errors — a dataset row exists in the DB but the S3 manifest upload that follows it has not been verified. Keeping `commit()` in the router means the entire HTTP handler succeeds or fails atomically.

## Detect in Diff

- `await db.commit()` or `await session.commit()` inside any file under `src/repositories/`
- `await db.commit()` inside any file under `src/services/` (services orchestrate; the router still owns the commit)
- `flush()` or `refresh()` called inside a router handler (should be in the repository)
- A repository method that returns without calling `flush()` on newly-created ORM objects (caller gets a stale object without DB-generated fields like `id`, `created_at`)

## Forbidden Patterns

```python
# ❌ HIGH — repository commits; partial write if the route errors after this call
class DatasetRepository:
    async def create(self, dataset: Dataset) -> Dataset:
        self.session.add(dataset)
        await self.session.commit()  # forbidden in repository
        await self.session.refresh(dataset)
        return dataset

# ❌ HIGH — service commits; same problem, one layer higher
class DatasetService:
    async def create_dataset(self, body: DatasetCreateRequest) -> Dataset:
        dataset = Dataset(name=body.name, organization_id=body.organization_id)
        await self.repo.create(dataset)
        await self.session.commit()  # forbidden in service
        return dataset

# ❌ MEDIUM — router flushes manually; duplicates repository responsibility
@router.post("/datasets", response_model=Dataset, status_code=status.HTTP_201_CREATED)
async def create_dataset(body: DatasetCreateRequest, db: AsyncSession = Depends(get_db)):
    dataset = Dataset(name=body.name)
    db.add(dataset)
    await db.flush()   # belongs in repository
    await db.refresh(dataset)  # belongs in repository
    await db.commit()
    return dataset
```

## Correct Pattern

```python
# ✅ Repository: flush + refresh only
class DatasetRepository:
    def __init__(self, session: AsyncSession) -> None:
        self.session = session

    async def create(self, dataset: Dataset) -> Dataset:
        """Persist and hydrate a new dataset row."""
        self.session.add(dataset)
        await self.session.flush()    # writes to DB within transaction
        await self.session.refresh(dataset)  # loads server-generated fields (id, created_at)

        return dataset

# ✅ Service: orchestrates repository, no commit
class DatasetService:
    async def create_dataset(self, body: DatasetCreateRequest, organization_id: str) -> Dataset:
        dataset = Dataset(name=body.name, organization_id=organization_id)

        return await self.repo.create(dataset)

# ✅ Router: owns commit after all side-effects succeed
@router.post("/datasets", response_model=Dataset, status_code=status.HTTP_201_CREATED)
async def create_dataset(
    body: DatasetCreateRequest,
    organization_id: str = Header(..., alias="x-organization-id"),
    db: AsyncSession = Depends(get_db),
    dataset_service: DatasetService = Depends(get_dataset_service),
) -> Dataset:
    dataset = await dataset_service.create_dataset(body, organization_id)
    await db.commit()  # only here — after hooks, storage writes, etc. all succeed

    return dataset
```

## Relation to Other Rules

- Repositories are the only layer that touches `flush()` and `refresh()` — no layer below (models) or above (services, routers) should call these
- If a service needs to persist and return a hydrated object across multiple repositories, it should call each repository's create/update method and let the router commit at the end
