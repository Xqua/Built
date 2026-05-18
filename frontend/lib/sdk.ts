// frontend/lib/sdk.ts
import {
  createBuiltClient,
  getNodeInfo as _getNodeInfo,
  searchModels as _searchModels,
  createModel as _createModel,
  getModel as _getModel,
} from '@built/client'
import type { SearchOptions } from '@built/client'

// Body_create_model is not re-exported from the @built/client package index.
// Defined locally to match the generated schema shape.
export interface Body_create_model {
  name: string
  description: string
  license: string
  format: string
  tags: string
  file?: string | null
}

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

export async function getModel(username: string, slug: string) {
  return _getModel(baseUrl, username, slug)
}

export async function searchModels(query: string, options: SearchOptions = {}) {
  return _searchModels(baseUrl, query, options)
}

export async function createModel(
  username: string,
  formData: Body_create_model,
  accessToken: string,
) {
  return _createModel(baseUrl, username, formData, accessToken)
}
