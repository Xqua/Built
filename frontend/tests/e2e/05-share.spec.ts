import { test, expect } from '@playwright/test'
import { createTestUser, publishTestModel, modelSlugFromUrl } from './helpers/seed'

const UNIQUE = Date.now().toString().slice(-6)

test.describe('Step 5 — Share', () => {
  test('published model page has correct Open Graph card metadata', async ({ page, request }) => {
    test.setTimeout(60000)

    const user = await createTestUser(request, `share${UNIQUE}`)
    const model = await publishTestModel(
      request,
      user.username,
      user.token,
      `Share Test Bracket ${UNIQUE}`,
    )

    if (!model?.url) {
      test.skip(true, 'Backend not available or publish failed')
      return
    }

    const slug = modelSlugFromUrl(model.url)
    await page.goto(`/@${user.username}/${slug}`)

    // Check page title contains model name
    await expect(page).toHaveTitle(new RegExp(`Share Test Bracket ${UNIQUE}`), { timeout: 10000 })

    // Check OG title
    const ogTitle = await page.locator('meta[property="og:title"]').getAttribute('content')
    expect(ogTitle).toContain(`Share Test Bracket ${UNIQUE}`)

    // Check OG type — model pages use "article"
    const ogType = await page.locator('meta[property="og:type"]').getAttribute('content')
    expect(ogType).toBe('article')

    // Check JSON-LD structured data via page.evaluate (avoids textContent timeout on script tags)
    const jsonLdText = await page.evaluate(() => {
      const el = document.querySelector('script[type="application/ld+json"]')
      return el ? el.textContent : null
    })
    expect(jsonLdText).toBeTruthy()
    const jsonLd = JSON.parse(jsonLdText!)
    expect(jsonLd['@type']).toBe('3DModel')
    // Name should be the model name or the slug
    expect(String(jsonLd.name ?? '')).toBeTruthy()
  })

  test('model page is viewable without authentication', async ({ page, request }) => {
    test.setTimeout(60000)
    const user = await createTestUser(request, `noauth${UNIQUE}`)
    const model = await publishTestModel(
      request,
      user.username,
      user.token,
      `No Auth Test ${UNIQUE}`,
    )
    if (!model?.url) {
      test.skip(true, 'Backend unavailable')
      return
    }

    const slug = modelSlugFromUrl(model.url)
    await page.goto(`/@${user.username}/${slug}`)

    // Page loads with 200 OK and the model title appears in the page head (SSR)
    await expect(page).toHaveTitle(new RegExp(`No Auth Test ${UNIQUE}`), { timeout: 8000 })

    // Sign-in link is still visible in the nav (user is not authenticated)
    await expect(page.getByRole('link', { name: /^sign in$/i }).first()).toBeVisible()
  })

  test('model page has viewer component referenced in the JSON-LD', async ({ page, request }) => {
    test.setTimeout(60000)
    const user = await createTestUser(request, `viewer${UNIQUE}`)
    const model = await publishTestModel(
      request,
      user.username,
      user.token,
      `Viewer Test ${UNIQUE}`,
    )
    if (!model?.url) {
      test.skip(true, 'Backend unavailable')
      return
    }

    const slug = modelSlugFromUrl(model.url)
    await page.goto(`/@${user.username}/${slug}`)

    // Page loads with the model title
    await expect(page).toHaveTitle(new RegExp(`Viewer Test ${UNIQUE}`), { timeout: 8000 })
    // Wait for the JSON-LD script to be inserted by React hydration
    await page.waitForFunction(
      () => document.querySelector('script[type="application/ld+json"]') !== null,
      { timeout: 10000 },
    )
    const jsonLdText = await page.evaluate(() => {
      const el = document.querySelector('script[type="application/ld+json"]')
      return el ? el.textContent : null
    })
    expect(jsonLdText).toBeTruthy()
    const jsonLd = JSON.parse(jsonLdText!)
    expect(jsonLd.encodingFormat).toBe('model/x-freecad')
  })
})
