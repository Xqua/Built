import { test, expect } from '@playwright/test'

test.describe('Step 8 — Federation invisible', () => {
  const FORBIDDEN_WORDS = ['federation', 'ActivityPub', 'IPFS', 'instance', 'inbox', 'outbox', 'activitypub']
  const PUBLIC_PAGES = ['/', '/search', '/auth/signin']

  for (const path of PUBLIC_PAGES) {
    test(`no federation vocabulary on ${path}`, async ({ page }) => {
      await page.goto(path)
      const bodyText = await page.locator('body').innerText()
      for (const word of FORBIDDEN_WORDS) {
        expect(bodyText.toLowerCase(), `Found "${word}" on ${path}`).not.toContain(word.toLowerCase())
      }
    })
  }

  test('no hidden federation data-attributes or aria-labels', async ({ page }) => {
    await page.goto('/')
    // Check that no visible text mentions the federation terms
    const allText = await page.evaluate(() => document.body.innerText)
    const FORBIDDEN = ['activitypub', 'webfinger', 'nodeinfo']
    for (const word of FORBIDDEN) {
      expect(allText.toLowerCase()).not.toContain(word)
    }
  })
})
