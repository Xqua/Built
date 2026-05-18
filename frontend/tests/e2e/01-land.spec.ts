import { test, expect } from '@playwright/test'

test('homepage loads and shows models', async ({ page }) => {
  await page.goto('/')
  await expect(page).toHaveTitle(/Built/)
  // Hero section
  await expect(page.getByText(/open commons for parametric design/i)).toBeVisible()
  // Navigation
  await expect(page.getByRole('link', { name: /sign in/i })).toBeVisible()
  // Trending models section exists
  await expect(page.getByText(/trending/i)).toBeVisible()
})
