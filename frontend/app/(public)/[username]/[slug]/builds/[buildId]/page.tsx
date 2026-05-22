// Build detail page: /@{modelOwner}/{modelSlug}/builds/{buildId}
// Fetches the model's build list SSR and filters to the specific build for hydration.
import type { Metadata } from 'next'
import { getModel, getModelBuilds, getActorJson } from '@/lib/sdk'
import { getSessionToken } from '@/lib/auth'
import { auth } from '@/auth'
import { BuildDetailClient } from './client'

interface PageProps {
  params: Promise<{ username: string; slug: string; buildId: string }>
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { username: raw, slug, buildId } = await params
  const username = raw.replace(/^@/, '')

  try {
    const { data: model } = await getModel(username, slug)
    const modelName = model ? String((model as Record<string, unknown>).name ?? slug) : slug
    return {
      title: `Build of ${modelName} — Built`,
      description: `A community member built ${modelName}. See their photos, notes, and print settings.`,
      openGraph: {
        title: `Build of ${modelName} — Built`,
        description: `A community member built ${modelName}.`,
        type: 'article',
      },
    }
  } catch {
    return { title: `Build ${buildId} — Built` }
  }
}

export default async function BuildDetailPage({ params }: PageProps) {
  const { username: raw, slug, buildId } = await params
  const username = raw.replace(/^@/, '')

  const token = await getSessionToken()
  const session = await auth()
  const viewerUsername = session?.builtUsername ?? session?.user?.name ?? undefined

  let initialBuilds: unknown = null
  let initialModel: unknown = null
  let initialActor: unknown = null

  try {
    const { data } = await getModelBuilds(username, slug)
    initialBuilds = data ?? null
  } catch { /* client will fetch */ }

  try {
    const { data } = await getModel(username, slug)
    initialModel = data ?? null
  } catch { /* client will fetch */ }

  // We don't know the builder until we parse builds — resolve client-side
  // Actor data for the model owner is prefetched though
  try {
    const { data } = await getActorJson(username)
    initialActor = data ?? null
  } catch { /* client will fetch */ }

  return (
    <BuildDetailClient
      modelUsername={username}
      modelSlug={slug}
      buildId={buildId}
      initialBuilds={initialBuilds}
      initialModel={initialModel}
      initialModelActor={initialActor}
      token={token ?? undefined}
      viewerUsername={viewerUsername}
    />
  )
}
