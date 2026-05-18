// frontend/lib/sdk.ts
import { createBuiltClient } from '@built/client'

export const baseUrl = process.env.NEXT_PUBLIC_BUILT_API_URL ?? 'http://localhost:8001'

export const sdk = createBuiltClient({ baseUrl })

export function authedSdk(accessToken: string) {
  return createBuiltClient({ baseUrl, accessToken })
}
