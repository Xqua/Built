import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

test.describe('Step 1 — Land', () => {
  test('homepage loads with title, hero, and content', async ({ page }) => {
    await page.goto('/')
    await expect(page).toHaveTitle(/Built/)
    await expect(page.getByText(/open commons for parametric design/i)).toBeVisible()
  })

  test('homepage has no critical accessibility violations', async ({ page }) => {
    await page.goto('/')
    const results = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa'])
      .analyze()
    // Filter out known false positives from Next.js
    const critical = results.violations.filter(v => v.impact === 'critical' || v.impact === 'serious')
    if (critical.length > 0) {
      console.log('A11Y violations:', JSON.stringify(critical.map(v => ({ id: v.id, impact: v.impact, description: v.description })), null, 2))
    }
    expect(critical.length).toBe(0)
  })

  test('homepage has valid OpenGraph metadata', async ({ page }) => {
    await page.goto('/')
    const ogTitle = await page.locator('meta[property="og:title"]').getAttribute('content')
    expect(ogTitle).toBeTruthy()
    const ogType = await page.locator('meta[property="og:type"]').getAttribute('content')
    expect(ogType).toBe('website')
  })

  test('no federation vocabulary visible anywhere on homepage', async ({ page }) => {
    await page.goto('/')
    const bodyText = await page.locator('body').innerText()
    for (const word of ['federation', 'ActivityPub', 'IPFS', 'instance', 'inbox', 'outbox']) {
      expect(bodyText.toLowerCase()).not.toContain(word.toLowerCase())
    }
  })

  test('sign in link navigates to auth page', async ({ page, isMobile }) => {
    await page.goto('/')
    if (isMobile) {
      // On mobile, sign in is inside the hamburger sheet — open it first
      await page.getByRole('button', { name: /open menu/i }).click()
    }
    const signinEl = page.getByRole('link', { name: /sign in/i }).or(page.getByRole('button', { name: /sign in/i })).first()
    await signinEl.click()
    await expect(page).toHaveURL(/auth\/signin/)
  })
})
