// frontend/lib/sdk.ts
import {
  createBuiltClient,
  getNodeInfo as _getNodeInfo,
  searchModels as _searchModels,
  createModel as _createModel,
  getModel as _getModel,
  getModelBuilds as _getModelBuilds,
  getOutbox as _getOutbox,
  followActor as _followActor,
  submitBuilt as _submitBuilt,
  pinModel as _pinModel,
  createRemix as _createRemix,
  publishVersion as _publishVersion,
} from '@built/client'
import type { SearchOptions, BuiltActivity } from '@built/client'

// Body_create_model is not re-exported from the @built/client package index.
// Defined locally to match the generated schema shape.
export interface Body_create_model {
  name: string
  description: string
  license: string
  format: string
  tags: string
  file?: string | null
  thumbnail?: string | null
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

export async function getOutbox(username: string) {
  return _getOutbox(username, baseUrl)
}

export async function getModel(username: string, slug: string) {
  return _getModel(baseUrl, username, slug)
}

export async function getModelBuilds(username: string, slug: string) {
  return _getModelBuilds(baseUrl, username, slug)
}

export async function searchModels(query?: string, options: SearchOptions = {}) {
  return _searchModels(baseUrl, query, options)
}

export async function createModel(
  username: string,
  formData: Body_create_model,
  accessToken: string,
) {
  return _createModel(baseUrl, username, formData, accessToken)
}

export async function followActor(
  actorUsername: string,
  targetActorUrl: string,
  accessToken: string,
) {
  return _followActor(baseUrl, actorUsername, targetActorUrl, accessToken)
}

export async function submitBuilt(
  username: string,
  slug: string,
  body: BuiltActivity,
  accessToken: string,
) {
  return _submitBuilt(baseUrl, username, slug, body, accessToken)
}

export async function pinModel(
  username: string,
  slug: string,
  accessToken: string,
) {
  return _pinModel(baseUrl, username, slug, accessToken)
}

export async function createRemix(
  username: string,
  slug: string,
  formData: Parameters<typeof _createRemix>[3],
  accessToken: string,
) {
  return _createRemix(baseUrl, username, slug, formData, accessToken)
}

export async function publishVersion(
  username: string,
  slug: string,
  formData: Parameters<typeof _publishVersion>[3],
  accessToken: string,
) {
  return _publishVersion(baseUrl, username, slug, formData, accessToken)
}

export type { BuiltActivity }
