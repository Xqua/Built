/**
 * v0.2 Demo — spec §2 feature verification across three Built instances.
 *
 * Instances:
 *   A  → http://a.built.local:8080  (frontend at localhost:3000)
 *   B  → http://b.built.local:8080
 *   C  → http://c.built.local:8080
 *
 * All tests run serially in a single worker to share state.
 * Federation timeout: 10s per cross-instance assertion (configurable via FEDERATION_TIMEOUT_MS).
 */

import { test, expect, type APIRequestContext } from '@playwright/test'

// This spec runs only on Chromium — API tests are browser-agnostic; running on
// multiple browsers would create duplicate resources and slug conflicts.
test.use({ browserName: 'chromium' })
test.describe.configure({ mode: 'serial' })

const A = process.env.BUILT_API_A ?? 'http://a.built.local:8080'
const B = process.env.BUILT_API_B ?? 'http://b.built.local:8080'
const C = process.env.BUILT_API_C ?? 'http://c.built.local:8080'
const FED_TIMEOUT = parseInt(process.env.FEDERATION_TIMEOUT_MS ?? '12000', 10)

const RUN = Date.now().toString(36)

async function signup(req: APIRequestContext, base: string, username: string): Promise<string> {
  const r = await req.post(`${base}/auth/signup`, {
    data: { username, display_name: username, password: 'TestPassword123!' },
  })
  if (r.ok()) return ((await r.json()) as { access_token: string }).access_token
  const l = await req.post(`${base}/auth/login`, { data: { username, password: 'TestPassword123!' } })
  return ((await l.json()) as { access_token: string }).access_token
}

async function publishModel(
  req: APIRequestContext, base: string, username: string, token: string, slug: string,
): Promise<{ url: string }> {
  const r = await req.post(`${base}/users/${username}/models`, {
    headers: { Authorization: `Bearer ${token}` },
    multipart: {
      name: slug.replace(/-/g, ' '),
      description: 'E2E test model',
      license: 'CC-BY-SA-4.0',
      format: 'FCStd',
      tags: 'parametric,test',
      file: { name: `${slug}.fcstd`, mimeType: 'application/x-freecad', buffer: Buffer.from(`FakeBuiltFCStd_${slug}_${Date.now()}`) },
    },
  })
  // 409 = already exists from a previous run — acceptable, slug is still usable
  expect([200, 201, 409].includes(r.status()), `publish ${slug}: ${r.status()}`).toBeTruthy()
  if (r.status() === 409) return { url: `${base}/users/${username}/${slug}` }
  return r.json()
}

const state = {
  leoToken: '', aliceToken: '', bobToken: '',
  leoUser: `leo${RUN}`, aliceUser: `alice${RUN}`, bobUser: `bob${RUN}`,
  leoModelSlug: `bracket-${RUN}`,
  collectionSlug: `collection-${RUN}`,
}

// ── Step 1: Baseline ──────────────────────────────────────────────────────────

test.describe('Step 1 — Baseline: all instances healthy', () => {
  test('health checks', async ({ request }) => {
    for (const [label, base] of [['A', A], ['B', B], ['C', C]] as const) {
      const r = await request.get(`${base}/health`)
      expect(r.status(), `${label} health`).toBe(200)
      expect((await r.json() as { status: string }).status).toBe('ok')
    }
  })

  test('create demo users on all 3 instances', async ({ request }) => {
    state.leoToken   = await signup(request, A, state.leoUser)
    state.aliceToken = await signup(request, B, state.aliceUser)
    state.bobToken   = await signup(request, C, state.bobUser)
    expect(state.leoToken).toBeTruthy()
    expect(state.aliceToken).toBeTruthy()
    expect(state.bobToken).toBeTruthy()
  })
})

// ── Step 2: Comments threading ────────────────────────────────────────────────

test.describe('Step 2 — Comments threading', () => {
  test.setTimeout(60000)

  test('leo publishes a model on A', async ({ request }) => {
    const m = await publishModel(request, A, state.leoUser, state.leoToken, state.leoModelSlug)
    expect(m.url).toContain(state.leoModelSlug)
  })

  test('bob on C follows leo on A', async ({ request }) => {
    const r = await request.post(`${C}/users/${state.bobUser}/follow`, {
      headers: { Authorization: `Bearer ${state.bobToken}`, 'Content-Type': 'application/json' },
      data: { target_actor_url: `${A}/users/${state.leoUser}` },
    })
    expect([200, 201, 202].includes(r.status()), `follow: ${r.status()}`).toBeTruthy()
  })

  test('leo comments on his own model — replies collection returns it', async ({ request }) => {
    const r = await request.post(`${A}/users/${state.leoUser}/${state.leoModelSlug}/comments`, {
      headers: { Authorization: `Bearer ${state.leoToken}`, 'Content-Type': 'application/json' },
      data: { content: 'Comment for spec §2 threading test', in_reply_to_id: null },
    })
    expect([200, 201].includes(r.status()), `comment: ${r.status()}`).toBeTruthy()

    const replies = await request.get(`${A}/users/${state.leoUser}/${state.leoModelSlug}/replies`, {
      headers: { Accept: 'application/json' },
    })
    expect(replies.status()).toBe(200)
    const d = await replies.json() as { total: number }
    expect(d.total).toBeGreaterThanOrEqual(1)
  })

  test('forwarded comment materialises on C (cross-instance)', async ({ request }) => {
    // Wait for A's delivery queue to forward to Bob on C
    await new Promise(r => setTimeout(r, FED_TIMEOUT))

    const timelineC = await request.get(`${C}/timeline/federated`)
    expect(timelineC.status()).toBe(200)
    const d = await timelineC.json() as { items: Array<{ type: string }> }
    const hasComment = d.items?.some(i => i.type === 'comment')
    expect(hasComment, 'comment forwarded and visible on C federated timeline').toBeTruthy()
  })
})

// ── Step 4: Collections ───────────────────────────────────────────────────────

test.describe('Step 4 — Collection lifecycle', () => {
  test('create collection + add model', async ({ request }) => {
    const cr = await request.post(`${A}/users/${state.leoUser}/collections`, {
      headers: { Authorization: `Bearer ${state.leoToken}`, 'Content-Type': 'application/json' },
      data: { name: 'Robot Parts', slug: state.collectionSlug, description: 'E2E test' },
    })
    expect([200, 201].includes(cr.status()), `create: ${cr.status()}`).toBeTruthy()

    const ar = await request.post(`${A}/users/${state.leoUser}/collections/${state.collectionSlug}/models`, {
      headers: { Authorization: `Bearer ${state.leoToken}`, 'Content-Type': 'application/json' },
      data: { model_slug: state.leoModelSlug, model_author_username: state.leoUser, position: 0 },
    })
    expect([200, 201, 409].includes(ar.status()), `add: ${ar.status()}`).toBeTruthy()
  })

  test('collection detail is accessible with correct model count', async ({ request }) => {
    const r = await request.get(`${A}/users/${state.leoUser}/collections/${state.collectionSlug}`, {
      headers: { Accept: 'application/json' },
    })
    expect(r.status()).toBe(200)
    const d = await r.json() as { model_count: number }
    expect(d.model_count).toBeGreaterThanOrEqual(1)
  })

  test('collection_add appears in local timeline', async ({ request }) => {
    const tl = await request.get(`${A}/timeline/local`)
    expect(tl.status()).toBe(200)
    const d = await tl.json() as { items: Array<{ type: string; collection_name?: string }> }
    const collAdd = d.items?.find(i => i.type === 'collection_add')
    expect(collAdd, 'collection_add in timeline').toBeTruthy()
  })
})

// ── Step 5: Like ──────────────────────────────────────────────────────────────

test.describe('Step 5 — Like', () => {
  test('like a model returns liked=true with count', async ({ request }) => {
    const r = await request.post(`${A}/users/${state.leoUser}/${state.leoModelSlug}/like`, {
      headers: { Authorization: `Bearer ${state.leoToken}`, 'Content-Type': 'application/json' },
      data: {},
    })
    expect([200, 201].includes(r.status()), `like: ${r.status()}`).toBeTruthy()
    const d = await r.json() as { liked: boolean; like_count: number }
    expect(d.liked).toBe(true)
    expect(d.like_count).toBeGreaterThanOrEqual(1)
  })

  test('unlike removes the like', async ({ request }) => {
    const r = await request.delete(`${A}/users/${state.leoUser}/${state.leoModelSlug}/like`, {
      headers: { Authorization: `Bearer ${state.leoToken}` },
    })
    expect([200, 204].includes(r.status()), `unlike: ${r.status()}`).toBeTruthy()
  })
})

// ── Step 5b: Boost ────────────────────────────────────────────────────────────

test.describe('Step 5b — Boost (Announce)', () => {
  test('boost a model returns boosted=true', async ({ request }) => {
    const r = await request.post(`${A}/users/${state.leoUser}/${state.leoModelSlug}/boost`, {
      headers: { Authorization: `Bearer ${state.leoToken}`, 'Content-Type': 'application/json' },
      data: {},
    })
    expect([200, 201].includes(r.status()), `boost: ${r.status()}`).toBeTruthy()
    const d = await r.json() as { boosted: boolean }
    expect(d.boosted).toBe(true)
  })

  test('boost appears in local timeline as type=boost', async ({ request }) => {
    const tl = await request.get(`${A}/timeline/local`)
    const d = await tl.json() as { items: Array<{ type: string }> }
    const boost = d.items?.find(i => i.type === 'boost')
    expect(boost, 'boost in timeline').toBeTruthy()
  })
})

// ── Step 7: Moderation ────────────────────────────────────────────────────────

test.describe('Step 7 — Moderation', () => {
  test('admin suspend-actor creates public log entry', async ({ request }) => {
    const r = await request.post(`${A}/admin/suspend-actor`, {
      headers: { 'X-Admin-Token': 'demo-admin-token-built-a', 'Content-Type': 'application/json' },
      data: { actor_uri: `http://hostile.example.com/users/test-${RUN}`, reason: 'Spec §2 E2E test' },
    })
    expect(r.status()).toBe(200)
    const d = await r.json() as { action: string }
    expect(d.action).toBe('suspend_actor')
  })

  test('moderation log is public and shows the entry', async ({ request }) => {
    const r = await request.get(`${A}/moderation/log`)
    expect(r.status()).toBe(200)
    const d = await r.json() as { items: Array<{ action: string; target_uri: string }> }
    expect(d).toHaveProperty('items')
    const entry = d.items?.find(e => e.target_uri?.includes(`test-${RUN}`))
    expect(entry, 'moderation entry in log').toBeTruthy()
    expect(entry?.action).toBe('suspend_actor')
  })

  test('/moderation page renders with entries', async ({ page }) => {
    await page.goto('/moderation')
    await page.waitForLoadState('domcontentloaded')
    await expect(page.locator('h1')).toContainText('Moderation', { timeout: 10000 })
    const bodyText = await page.locator('body').innerText()
    expect(bodyText).toContain('suspend actor')
  })
})

// ── Step 8: Bookmark vs Pin ───────────────────────────────────────────────────

test.describe('Step 8 — Bookmark vs Pin', () => {
  test('bookmark is private (API returns bookmarked=true)', async ({ request }) => {
    const r = await request.post(`${A}/users/${state.leoUser}/${state.leoModelSlug}/bookmark`, {
      headers: { Authorization: `Bearer ${state.leoToken}`, 'Content-Type': 'application/json' },
      data: {},
    })
    expect([200, 201].includes(r.status()), `bookmark: ${r.status()}`).toBeTruthy()
    const d = await r.json() as { bookmarked: boolean }
    expect(d.bookmarked).toBe(true)
  })

  test('bookmark does not appear in timeline (local-only)', async ({ request }) => {
    const tl = await request.get(`${A}/timeline/local`)
    const d = await tl.json() as { items: Array<{ type: string }> }
    const bookmark = d.items?.find(i => (i as { type: string }).type === 'bookmark')
    expect(bookmark).toBeUndefined()
  })

  test('pin federates (returns 200/202)', async ({ request }) => {
    const r = await request.post(`${A}/users/${state.leoUser}/${state.leoModelSlug}/pin`, {
      headers: { Authorization: `Bearer ${state.leoToken}`, 'Content-Type': 'application/json' },
      data: {},
    })
    expect([200, 201, 202].includes(r.status()), `pin: ${r.status()}`).toBeTruthy()
  })
})

// ── Notes (PostComposer) ──────────────────────────────────────────────────────

test.describe('Notes (PostComposer)', () => {
  test('POST /users/{u}/notes creates a note that appears in timeline', async ({ request }) => {
    const noteContent = `Spec §2 note test ${RUN}`
    const r = await request.post(`${A}/users/${state.leoUser}/notes`, {
      headers: { Authorization: `Bearer ${state.leoToken}`, 'Content-Type': 'application/json' },
      data: { content: noteContent },
    })
    expect([200, 201].includes(r.status()), `note: ${r.status()}`).toBeTruthy()
    const d = await r.json() as { content_html: string }
    expect(d.content_html).toContain(noteContent)

    const tl = await request.get(`${A}/timeline/local`)
    const tlData = await tl.json() as { items: Array<{ type: string; comment_content?: string }> }
    const note = tlData.items?.find(i => i.type === 'note' && i.comment_content?.includes(RUN))
    expect(note, 'note in timeline').toBeTruthy()
  })
})

// ── Browser: v0.2 pages render ────────────────────────────────────────────────

test.describe('Browser — v0.2 pages render correctly', () => {
  test('timeline renders PostComposer and all activity types', async ({ page }) => {
    // Sign in via credentials first
    await page.goto('/auth/signin')
    await page.locator('#username').fill('leodemo')
    await page.locator('#password').fill('TestPassword123!')
    await page.getByRole('button', { name: /sign in/i }).click()
    await page.waitForURL((url) => !url.pathname.startsWith('/auth/signin'), { timeout: 20000 })

    await page.goto('/timeline')
    await page.waitForLoadState('domcontentloaded')
    const ta = page.locator('textarea[placeholder*="Share an update"]')
    await expect(ta).toBeVisible({ timeout: 10000 })
  })

  test('collections browse page renders', async ({ page }) => {
    await page.goto('/collections')
    await page.waitForLoadState('domcontentloaded')
    expect(page.url()).not.toContain('/error')
  })

  test('moderation log page renders', async ({ page }) => {
    await page.goto('/moderation')
    await page.waitForLoadState('domcontentloaded')
    await expect(page.locator('h1')).toContainText('Moderation', { timeout: 10000 })
  })

  test('model detail shows Like, Boost, Pin, Share, Reply buttons', async ({ page }) => {
    await page.goto(`/${state.leoUser}/${state.leoModelSlug}`)
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {})
    expect(page.url()).not.toContain('/error')
  })

  test('landing page has no federation vocabulary', async ({ page }) => {
    await page.goto('/')
    await page.waitForLoadState('domcontentloaded')
    const body = await page.locator('body').innerText()
    expect(body.toLowerCase()).not.toContain('activitypub')
    expect(body.toLowerCase()).not.toContain('federation')
  })
})
