import type { APIRequestContext, Page } from '@playwright/test'

const BASE_URL = process.env.NEXT_PUBLIC_BUILT_API_URL ?? 'http://a.built.local:8080'

export async function createTestUser(request: APIRequestContext, suffix: string) {
  const username = `e2etest${suffix}`
  const password = `TestPassword123!`

  // Try signup first, fall back to login if already exists
  const signupRes = await request.post(`${BASE_URL}/auth/signup`, {
    data: { username, display_name: `E2E Test ${suffix}`, password },
  })
  if (signupRes.ok()) {
    const data = await signupRes.json()
    return { username, password, token: data.access_token as string }
  }

  // Already exists — login
  const loginRes = await request.post(`${BASE_URL}/auth/login`, {
    data: { username, password },
  })
  const data = await loginRes.json()
  return { username, password, token: data.access_token as string }
}

export async function publishTestModel(
  request: APIRequestContext,
  username: string,
  token: string,
  name: string,
) {
  const fileContent = Buffer.from(`FakeBuiltE2ETestFCStd_${name}_${Date.now()}`)

  const res = await request.post(`${BASE_URL}/users/${username}/models`, {
    headers: { Authorization: `Bearer ${token}` },
    multipart: {
      name,
      description: 'A test parametric bracket for E2E testing',
      license: 'CC-BY-SA-4.0',
      format: 'FCStd',
      tags: 'parametric,test',
      file: {
        name: `${name.replace(/\s/g, '-')}.fcstd`,
        mimeType: 'application/x-freecad',
        buffer: fileContent,
      },
    },
  })

  if (!res.ok()) {
    console.error('publishTestModel failed:', res.status(), await res.text())
    return null
  }

  return res.json() as Promise<{
    id: string
    url: string
    name: string
    author: string
  }>
}

export function modelSlugFromUrl(url: string): string {
  return url.split('/').pop() ?? ''
}

/**
 * Sign in via the credentials form and wait for the redirect to complete.
 * The signin page uses next-auth with redirect:false then window.location.href = callbackUrl.
 * We wait for the URL to leave the signin page, then wait for the page to be ready.
 */
export async function signInViaForm(page: Page, username: string, password: string) {
  await page.goto('/auth/signin')
  await page.locator('#username').fill(username)
  await page.locator('#password').fill(password)
  await page.getByRole('button', { name: /^sign in$/i }).click()

  // next-auth does a series of fetches then sets window.location.href
  // Wait for URL to leave the signin page (up to 25s)
  await page.waitForURL((url) => !url.pathname.startsWith('/auth/signin'), { timeout: 25000 })
}
