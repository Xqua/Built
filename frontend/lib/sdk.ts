// frontend/lib/sdk.ts
import {
  createBuiltClient,
  getNodeInfo as _getNodeInfo,
  searchModels as _searchModels,
} from '@built/client'
import type { SearchOptions } from '@built/client'

export const baseUrl = process.env.NEXT_PUBLIC_BUILT_API_URL ?? 'http://localhost:8001'

export const sdk = createBuiltClient({ baseUrl })

export function authedSdk(accessToken: string) {
  return createBuiltClient({ baseUrl, accessToken })
}

// Re-export SDK functions with the configured baseUrl already bound.
// Server components import these from @/lib/sdk — never from @built/client directly.

export async function getNodeInfo() {
  return _getNodeInfo(baseUrl)
}

export async function searchModels(query: string, options: SearchOptions = {}) {
  return _searchModels(baseUrl, query, options)
}
