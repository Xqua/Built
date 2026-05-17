# Rule: tenant-isolation

## Rule

Every database query, storage operation, and vector search must be scoped to the requesting organization. Cross-tenant data access is a data sovereignty violation regardless of whether it is read or write.

## Severity

CRITICAL. Data sovereignty is the core product guarantee.

## Why

The data-cluster runs per client but serves multiple tenants within that client's infrastructure. A query that omits `organization_id` scoping returns or modifies data from all tenants. There is no second line of defense.

## Detect in Diff

Flag the following in changed lines:

- `select(Model)` without `.where(Model.organization_id == organization_id)` or equivalent
- `db.get(Model, id)` — fetches by primary key with no org check; attacker can enumerate other tenants' records
- MinIO/S3 operations using a bucket path that doesn't include the organization slug
- Qdrant collection queries without a `must` filter on `organization_id` payload field
- Any function that accepts `organization_id` as parameter but doesn't pass it to all sub-calls
- `organization_id` extracted from the request body instead of from the `x-organization-id` header

## Forbidden Patterns

```python
# ❌ CRITICAL — no tenant scope, returns all orgs' data
datasets = await db.execute(select(Dataset))

# ❌ CRITICAL — fetches by ID only, no org check
dataset = await db.get(Dataset, dataset_id)

# ❌ CRITICAL — org from body (attacker-controlled)
@router.get("/datasets")
async def list_datasets(body: RequestWithOrg):
    org_id = body.organization_id  # must come from header, not body

# ❌ CRITICAL — storage path without org scope
path = f"datasets/{dataset_id}/file.pdf"  # any tenant can access
```

## Correct Pattern

```python
# ✅ Always scope to organization
datasets = await db.execute(
    select(Dataset)
    .where(Dataset.organization_id == organization_id)
    .order_by(Dataset.created_at.desc())
)

# ✅ Fetch by ID + org — raises 404 if org doesn't own it
result = await db.execute(
    select(Dataset)
    .where(Dataset.id == dataset_id, Dataset.organization_id == organization_id)
)
dataset = result.scalar_one_or_none()
if dataset is None:
    raise HTTPException(status_code=404, detail="Dataset not found")

# ✅ org_id always from header (platform-injected, not user-controlled)
@router.get("/datasets")
async def list_datasets(
    organization_id: str = Header(..., alias="x-organization-id"),
    db: AsyncSession = Depends(get_db),
):
    ...

# ✅ Storage path includes org slug
path = f"organizations/{organization_slug}/datasets/{dataset_id}/file.pdf"
```

## Relation to Other Rules

- `organization_id` must come from the `x-organization-id` header, injected by the platform proxy — never trust it from the request body (`fastapi-validation`)
- mTLS certificate validation must not be optional in non-test code — if XFCC header validation is bypassed, org isolation can be circumvented
