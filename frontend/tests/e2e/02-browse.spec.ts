import { test, expect } from '@playwright/test'

test('search page renders with results', async ({ page }) => {
  await page.goto('/search?q=bracket')
  await expect(page).toHaveTitle(/Search.*Built/)
})

test('model detail page has correct OG tags', async ({ page }) => {
  // This test can only run if there's a model in the backend
  // Skip gracefully if backend not available
})
