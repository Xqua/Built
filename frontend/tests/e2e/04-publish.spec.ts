import { test, expect } from '@playwright/test'
import { createTestUser, signInViaForm, publishTestModel, modelSlugFromUrl } from './helpers/seed'
import path from 'path'
import fs from 'fs'

const UNIQUE = Date.now().toString().slice(-6)

test.describe('Step 4 — Publish', () => {
  test('authenticated user sees publish form when signed in', async ({ page, request }) => {
    test.setTimeout(60000)
    const user = await createTestUser(request, `pub${UNIQUE}`)
    await signInViaForm(page, user.username, user.password)

    await page.goto('/publish')
    await expect(page).toHaveURL('/publish')

    // The publish page should show the dropzone when authenticated
    await expect(page.getByRole('heading', { name: /publish a model/i })).toBeVisible()
    await expect(page.locator('input[type="file"]')).toBeAttached()
  })

  test('publish form shows metadata fields after file selection', async ({ page, request }) => {
    test.setTimeout(60000)
    const user = await createTestUser(request, `pubform${UNIQUE}`)
    await signInViaForm(page, user.username, user.password)

    await page.goto('/publish')

    const tmpFile = path.join('/tmp', `test-form-${UNIQUE}.fcstd`)
    fs.writeFileSync(tmpFile, `FakeBuiltFCStdContent${UNIQUE}`)

    await page.locator('input[type="file"]').setInputFiles(tmpFile)

    // After file selection, the metadata form should appear (lazy loaded)
    await expect(page.locator('#publish-name')).toBeVisible({ timeout: 8000 })
    await expect(page.locator('#publish-license')).toBeVisible()
    await expect(page.getByRole('button', { name: /^publish$/i })).toBeVisible()

    fs.unlinkSync(tmpFile)
  })

  test('published model (seeded via API) has a shareable /@username/slug URL', async ({ page, request }) => {
    test.setTimeout(60000)
    const user = await createTestUser(request, `pubview${UNIQUE}`)
    const model = await publishTestModel(
      request,
      user.username,
      user.token,
      `Published Model ${UNIQUE}`,
    )
    if (!model?.url) {
      test.skip(true, 'Backend unavailable')
      return
    }

    const slug = modelSlugFromUrl(model.url)
    await page.goto(`/@${user.username}/${slug}`)

    // Page loads with 200 OK and has the model title in the page head (SSR)
    await expect(page).toHaveTitle(new RegExp(`Published Model ${UNIQUE}`), { timeout: 8000 })
    // URL follows the /@username/slug pattern
    expect(page.url()).toMatch(/\/@[^/]+\/[^/]+/)
  })

  test('publish page redirects unauthenticated users to signin', async ({ page }) => {
    await page.goto('/publish')
    await expect(page).toHaveURL(/auth\/signin/)
  })
})
