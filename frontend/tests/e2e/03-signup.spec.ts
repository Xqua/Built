import { test, expect } from '@playwright/test'

test.describe('Step 3 — Sign up', () => {
  test('signup page renders correctly with all required form fields', async ({ page }) => {
    await page.goto('/auth/signup')
    await expect(page.locator('#username')).toBeVisible()
    await expect(page.locator('#display_name')).toBeVisible()
    await expect(page.locator('#password')).toBeVisible()
    await expect(page.getByRole('button', { name: /sign up/i })).toBeVisible()
  })

  test('signup page has no federation vocabulary', async ({ page }) => {
    await page.goto('/auth/signup')
    const bodyText = await page.locator('body').innerText()
    for (const word of ['ActivityPub', 'IPFS', 'instance']) {
      expect(bodyText.toLowerCase()).not.toContain(word.toLowerCase())
    }
  })

  test('signup page shows heading and link to signin', async ({ page }) => {
    await page.goto('/auth/signup')
    await expect(page.getByRole('heading', { name: /create an account/i })).toBeVisible()
    // There are 2 "Sign in" links: one in nav, one in the form footer — both should be visible
    await expect(page.getByRole('link', { name: /^sign in$/i }).first()).toBeVisible()
  })

  test('signin form accepts credentials and authenticates user', async ({ page, request }) => {
    test.setTimeout(60000)

    // Seed: create a test user via the backend API (bypasses CORS)
    const suffix = `su${Date.now().toString().slice(-8)}`
    const username = `e2etest${suffix}`
    const password = 'TestPassword123!'
    await request.post('http://a.built.local:8080/auth/signup', {
      data: { username, display_name: `E2E ${suffix}`, password },
    })

    // Sign in via the credentials form on the frontend (same-origin, no CORS issue)
    await page.goto('/auth/signin')
    await page.locator('#username').fill(username)
    await page.locator('#password').fill(password)
    await page.getByRole('button', { name: /^sign in$/i }).click()

    // next-auth does an async flow then calls window.location.href
    await page.waitForURL((url) => !url.pathname.startsWith('/auth/'), { timeout: 25000 })

    // Should land on home page
    await expect(page).toHaveURL(/^http:\/\/localhost:3000\/?$/)

    // Nav no longer shows "Sign in" — shows user button instead
    await expect(page.getByRole('link', { name: /^sign in$/i })).not.toBeVisible()
  })
})
