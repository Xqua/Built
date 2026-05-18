# 03 — Testing

## 1. Three Suites

| Suite | Tool | Scope | When |
|---|---|---|---|
| Unit | Vitest | Pure functions, utilities, constants, query key structure | Every commit |
| Component | Vitest + RTL | Component render, three UI states, forms, mutations | Every commit |
| E2E | Playwright | 8-step stranger demo + critical paths | Every PR |

All three suites run in CI. A PR is not mergeable if any suite has failures.

---

## 2. Coverage Policy

No percentage gates. Coverage is enforced by structure:

- Every `components/[type]/[feature]/name.tsx` file has a corresponding test
  file at the same path under `__tests__/` or co-located as `name.test.tsx`.
- Every `app/*/page.tsx` has at least one Playwright test in `tests/e2e/`.

If a file exists without a test file, that is a coverage gap and a review
finding.

---

## 3. Component Test Requirements

### Three-state test (required for every async component)

Every component that fetches data must have explicit tests for all three UI
states defined in the architecture. Use MSW to intercept at the network level.

**Loading** — skeleton renders with the correct shape:
```tsx
it('shows skeleton while loading', () => {
  server.use(http.get('/api/models', () => new Promise(() => {}))) // never resolves
  render(<ModelList />)
  expect(screen.getAllByTestId('card-model-skeleton')).toHaveLength(3)
})
```

**Empty** — message and CTA are visible:
```tsx
it('shows empty state when no models exist', async () => {
  server.use(http.get('/api/models', () => HttpResponse.json([])))
  render(<ModelList />)
  expect(await screen.findByText(/no models yet/i)).toBeInTheDocument()
  expect(screen.getByRole('link', { name: /publish your first/i })).toBeInTheDocument()
})
```

**Error** — message and retry button visible; `refetch` called on click:
```tsx
it('shows error state and calls refetch on retry', async () => {
  server.use(http.get('/api/models', () => HttpResponse.error()))
  render(<ModelList />)
  expect(await screen.findByText(copy.common.tryAgain)).toBeInTheDocument()
  await userEvent.click(screen.getByRole('button', { name: copy.common.tryAgain }))
  // assert refetch was triggered — verify via MSW request count or a spy on the query
})
```

### Form tests

**Invalid submit shows validation error:**
```tsx
it('shows validation error on empty submit', async () => {
  render(<FormModelPublish onSubmit={vi.fn()} />)
  await userEvent.click(screen.getByRole('button', { name: copy.models.publish }))
  expect(await screen.findByText(/slug is required/i)).toBeInTheDocument()
})
```

**Valid submit calls `onSubmit` with typed data:**
```tsx
it('calls onSubmit with correct data on valid submit', async () => {
  const onSubmit = vi.fn().mockResolvedValue(undefined)
  render(<FormModelPublish onSubmit={onSubmit} />)
  await userEvent.type(screen.getByLabelText(/title/i), 'My Model')
  await userEvent.type(screen.getByLabelText(/slug/i), 'my-model')
  await userEvent.click(screen.getByRole('button', { name: copy.models.publish }))
  await waitFor(() => expect(onSubmit).toHaveBeenCalledWith(
    expect.objectContaining({ title: 'My Model', slug: 'my-model' })
  ))
})
```

### Mutation hook tests

Every mutation hook's `onSuccess` must trigger `queryClient.invalidateQueries`
on the correct keys:

```tsx
it('invalidates model list on successful publish', async () => {
  const invalidate = vi.spyOn(queryClient, 'invalidateQueries')
  // trigger mutation and await onSuccess
  await act(async () => { result.current.mutate(payload) })
  expect(invalidate).toHaveBeenCalledWith(
    expect.objectContaining({ queryKey: modelKeys.all })
  )
})
```

---

## 4. E2E Coverage — The 8 Demo Steps

Each spec file maps to one step of the stranger demo from `00-meta.md`. Tests
run in order; later specs may depend on auth state established in `03-signup`.

```
tests/e2e/
  01-land.spec.ts          — homepage loads, trending models visible, no auth required
  02-browse.spec.ts        — 3D viewer loads, model lineage visible
  03-signup.spec.ts        — GitHub OAuth flow, session cookie set
  04-publish.spec.ts       — drag file onto dropzone, fill form, publish, URL created
  05-share.spec.ts         — OG tags (og:title, og:image, og:url) present on model page
  06-social.spec.ts        — follow an actor, build activity recorded with photo
  07-remix.spec.ts         — remix flow creates new model, lineage visible both ways
  08-federation.spec.ts    — axe-core scan passes, words "instance"/"federation"/"IPFS" absent
```

`08-federation.spec.ts` runs `@axe-core/playwright` against every public page.
Accessibility violations fail the suite.

---

## 5. Setup

### Vitest config

```typescript
// vitest.config.ts
export default defineConfig({
  test: {
    globals: true,
    environment: 'jsdom',
    setupFiles: ['./tests/setup.ts'],
  },
})
```

### MSW setup file (`tests/setup.ts`)

```typescript
import { beforeAll, afterEach, afterAll } from 'vitest'
import { server } from './mocks/server'

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }))
afterEach(() => server.resetHandlers())
afterAll(() => server.close())
```

MSW intercepts HTTP at the network level — components under test make real
`fetch` calls that MSW intercepts. Never mock the SDK or query hooks directly.

### Interactions

Use `@testing-library/user-event` for all user interactions. `fireEvent` is
forbidden — it does not simulate real browser event sequences.

```typescript
// ✅
await userEvent.click(button)
await userEvent.type(input, 'hello')

// ❌
fireEvent.click(button)
```

### Playwright + axe

```typescript
// tests/e2e/08-federation.spec.ts (excerpt)
import AxeBuilder from '@axe-core/playwright'

test('homepage has no accessibility violations', async ({ page }) => {
  await page.goto('/')
  const results = await new AxeBuilder({ page }).analyze()
  expect(results.violations).toEqual([])
})
```

---

## 6. What NOT to Test

- Implementation details (internal state, private functions, refs)
- Snapshots — they break on trivial markup changes and provide no signal
- External SDK behavior — `@built/client` is tested by its own suite
- CSS and visual appearance — use Chromatic or manual review for visual regressions
- Next.js framework behavior (routing, middleware) — test your code, not the framework
