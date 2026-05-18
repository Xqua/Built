# Rule: layer-architecture

## Rule
Code must flow strictly through Core → Schemas → Repositories → Services → Domains (routers); no layer may skip a level, import from a higher layer, or receive dependencies by direct import instead of `Depends()`.

## Severity
HIGH

## Why
Layer violations create hidden coupling that makes the codebase brittle. A repository that imports a service creates a circular dependency. A router that instantiates a repository directly bypasses the dependency injection graph, making it impossible to override dependencies in tests, impossible to mock individual layers, and impossible to trace the origin of a session or connection. The architecture only delivers its testability and isolation guarantees if the hierarchy is strictly enforced.

## Detect in Diff

- `from ...repositories.` import inside a file under `src/schemas/` or `src/core/` — schemas must not know about repositories
- `from ...services.` import inside a file under `src/repositories/` — repositories must not know about services
- `from ...domains.` import anywhere below `src/domains/` — routers are the top layer; nothing imports from them
- `Repository(session)` instantiated directly inside a router handler instead of through `Depends(get_*_repository)`
- `Service(...)` instantiated directly inside a router handler instead of through `Depends(get_*_service)`
- A `Depends()` chain that skips a layer (e.g., a service dependency function that does not depend on a repository dependency function but creates the repository inline)
- `request.app.state.*` accessed outside of a `get_*` dependency function in `core/dependencies.py`

## Forbidden Patterns

```python
# ❌ HIGH — router bypasses DI, instantiates repository directly
@router.get("/entries")
async def list_entries(
    db: AsyncSession = Depends(get_database),
    organization_id: str = Header(..., alias="x-organization-id"),
):
    repo = EntryRepository(db)  # direct instantiation — bypasses injection graph
    return await repo.get_by_org(organization_id)

# ❌ HIGH — repository imports a service (upward layer violation)
# src/repositories/entry.py
from ..services.webhook_sync_service import WebhookSyncService  # forbidden

# ❌ HIGH — service imports from a router (upward layer violation)
# src/services/entry_service.py
from ..domains.entries.router import router  # forbidden

# ❌ MEDIUM — schema imports from repository (downward skip)
# src/schemas/entry.py
from ..repositories.entry import EntryRepository  # schemas must be pure Pydantic

# ❌ MEDIUM — app.state accessed in route handler directly
@router.post("/embed")
async def embed_text(body: EmbedRequest, request: Request):
    service = request.app.state.embedding_service  # must go through a Depends() function
    return await service.embed(body.text)
```

## Correct Pattern

```python
# ✅ Dependency hierarchy in src/core/dependencies.py

# Level 1 — Infrastructure
async def get_database(request: Request) -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        yield session

def get_storage(request: Request) -> S3StorageClient:
    return request.app.state.storage_client

# Level 2 — Repositories depend on infrastructure
def get_entry_repository(db: DatabaseDep) -> EntryRepository:
    return EntryRepository(db)

EntryRepoDep = Annotated[EntryRepository, Depends(get_entry_repository)]

# Level 3 — Services depend on repositories (and infrastructure)
def get_entry_service(
    repo: EntryRepoDep,
    storage: StorageDep,
) -> EntryService:
    return EntryService(repo, storage)

EntryServiceDep = Annotated[EntryService, Depends(get_entry_service)]

# ✅ Router uses only Depends() — never instantiates anything directly
@router.get("", response_model=list[Entry])
async def list_entries(
    organization_id: str = Header(..., alias="x-organization-id"),
    entry_service: EntryServiceDep = ...,
) -> list[Entry]:
    return await entry_service.list_by_org(organization_id)

# ✅ app.state accessed only through a dependency function
def get_embedding_service(request: Request) -> EmbeddingService:
    if not hasattr(request.app.state, "embedding_service"):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Embedding service not available",
        )

    return request.app.state.embedding_service

EmbeddingServiceDep = Annotated[EmbeddingService, Depends(get_embedding_service)]
```

## Layer Import Rules Summary

| Layer | May import from | Must NOT import from |
|---|---|---|
| `core/` | stdlib, third-party | schemas, repositories, services, domains |
| `schemas/` | core, stdlib, third-party | repositories, services, domains |
| `repositories/` | core, schemas | services, domains |
| `services/` | core, schemas, repositories | domains |
| `domains/` | core, schemas, services (via Depends) | other domains' internals |

## Relation to Other Rules

- All session management follows from this hierarchy — `commit()` belongs in routers because routers are the top layer; see `repository-commit-discipline`
- Circular imports resolved with deferred function-level imports — only allowed within `services/` for optional heavy dependencies (e.g., Qdrant client)
