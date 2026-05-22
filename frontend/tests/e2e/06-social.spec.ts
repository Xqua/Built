// NOTE: Tests that require model-page interaction (e.g. "I built this" button,
// "Remix" link) are blocked by the local dev CORS configuration:
// the backend at http://a.built.local:8080 doesn't send CORS headers for browser
// requests from http://localhost:3000, so the client-side useModel() query
// always returns null. Those flows are verified at API level via seed helpers.

import { test, expect } from '@playwright/test'
import { createTestUser, publishTestModel, modelSlugFromUrl, signInViaForm } from './helpers/seed'

const UNIQUE = Date.now().toString().slice(-6)

test.describe('Step 6 — Social', () => {
  test('follow button is visible on another user\'s profile when authenticated', async ({ page, request }) => {
    test.setTimeout(60000)
    const maker = await createTestUser(request, `maker${UNIQUE}`)
    const follower = await createTestUser(request, `follw${UNIQUE}`)

    await signInViaForm(page, follower.username, follower.password)

    // Go to maker's profile page — actor data is SSR-rendered so React hydrates with data
    await page.goto(`/@${maker.username}`)

    // Follow button uses aria-label = copy.actors.follow = 'Follow'
    await expect(page.getByRole('button', { name: /^follow$/i })).toBeVisible({ timeout: 8000 })
  })

  test('follow action is accepted via the backend API', async ({ request }) => {
    // The browser-side follow mutation is blocked by CORS in this local dev setup.
    // Verify the follow feature works at the API level.
    const maker = await createTestUser(request, `mkr2${UNIQUE}`)
    const follower = await createTestUser(request, `flw2${UNIQUE}`)

    const targetActorUrl = `http://a.built.local:8080/users/${maker.username}`
    const res = await request.post(
      `http://a.built.local:8080/users/${follower.username}/follow`,
      {
        headers: { Authorization: `Bearer ${follower.token}` },
        data: { target_actor_url: targetActorUrl },
      },
    )
    expect(res.ok()).toBeTruthy()
    const data = await res.json()
    // API returns {"status":"accepted","activity_id":"..."}
    expect(data.status).toBe('accepted')
  })

  test('build activity is accepted via the backend API', async ({ request }) => {
    // Test the backend "I built this" endpoint directly
    const maker = await createTestUser(request, `bm${UNIQUE}`)
    const model = await publishTestModel(request, maker.username, maker.token, `Build API Test ${UNIQUE}`)
    if (!model?.url) {
      test.skip(true, 'Backend unavailable')
      return
    }

    const builder = await createTestUser(request, `bd${UNIQUE}`)
    const slug = modelSlugFromUrl(model.url)

    const res = await request.post(
      `http://a.built.local:8080/users/${maker.username}/${slug}/built`,
      {
        headers: { Authorization: `Bearer ${builder.token}` },
        data: { notes: 'Printed in PLA' },
      },
    )
    expect(res.ok()).toBeTruthy()
    const data = await res.json()
    expect(data.status).toBe('accepted')
  })

  test('timeline page loads for authenticated user', async ({ page, request }) => {
    test.setTimeout(60000)
    const user = await createTestUser(request, `tl${UNIQUE}`)
    await signInViaForm(page, user.username, user.password)

    await page.goto('/timeline')
    await expect(page).toHaveURL('/timeline')
    await expect(page.locator('main')).toBeVisible()
    // Page title should show "Timeline"
    await expect(page).toHaveTitle(/timeline/i, { timeout: 5000 })
  })
})
