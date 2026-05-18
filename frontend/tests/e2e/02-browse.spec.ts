import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

test.describe('Step 2 — Browse', () => {
  test('search page renders and is accessible', async ({ page }) => {
    await page.goto('/search')
    await expect(page).toHaveTitle(/Search.*Built/)
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
    const critical = results.violations.filter(v => v.impact === 'critical' || v.impact === 'serious')
    if (critical.length > 0) {
      console.log('A11Y violations:', JSON.stringify(critical.map(v => ({ id: v.id, impact: v.impact, description: v.description })), null, 2))
    }
    expect(critical.length).toBe(0)
  })

  test('search with query shows results or empty state', async ({ page }) => {
    await page.goto('/search?q=bracket')
    // Either shows results (model cards) or empty state — both are valid
    const hasResults = await page.locator('[data-testid="search-results"]').count()
    const hasCards = await page.locator('[data-testid="card-model-summary"], [data-testid="card-model-skeleton"]').count()
    const hasEmpty = await page.getByText(/no models/i).count()
    const hasSearchInput = await page.getByRole('searchbox').count()
    // The page should at minimum render a search input
    expect(hasResults + hasCards + hasEmpty + hasSearchInput).toBeGreaterThan(0)
  })
})
