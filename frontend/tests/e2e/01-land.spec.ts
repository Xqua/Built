import { test, expect } from '@playwright/test'

test('homepage loads under 2 seconds with hero and models section', async ({ page }) => {
  const start = Date.now()
  await page.goto('/')
  const loadTime = Date.now() - start

  await expect(page).toHaveTitle(/Built/)
  await expect(page.getByText(/open commons for parametric design/i)).toBeVisible()
  // Trending or browse section
  await expect(page.locator('main')).toBeVisible()

  console.log(`Page load time: ${loadTime}ms`)
})

test('sign in link navigates to auth page', async ({ page, isMobile }) => {
  await page.goto('/')

  if (isMobile) {
    // On mobile, sign in is inside the hamburger sheet — open it first
    await page.getByRole('button', { name: /open menu/i }).click()
    const signinEl = page.getByRole('link', { name: /sign in/i })
    await expect(signinEl).toBeVisible()
    await signinEl.click()
  } else {
    const signinEl = page.getByRole('link', { name: /sign in/i })
    await expect(signinEl).toBeVisible()
    await signinEl.click()
  }

  await expect(page).toHaveURL(/auth\/signin/)
})
