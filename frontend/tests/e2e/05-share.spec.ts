import { test, expect } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'

test.describe('Step 5 — Share', () => {
  test('signin page has correct metadata and is accessible', async ({ page }) => {
    await page.goto('/auth/signin')
    await expect(page).toHaveTitle(/Sign in.*Built/)
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze()
    const critical = results.violations.filter(v => v.impact === 'critical' || v.impact === 'serious')
    if (critical.length > 0) {
      console.log('A11Y violations:', JSON.stringify(critical.map(v => ({ id: v.id, impact: v.impact, description: v.description })), null, 2))
    }
    expect(critical.length).toBe(0)
  })
})
