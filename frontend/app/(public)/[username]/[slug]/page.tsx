// Route: /@username/slug — model detail page
// URL convention: the folder is [username]; the leading '@' is stripped from params if present.
// The canonical display URL is /@username/slug but Next.js routes cannot use '@' as a folder prefix.
// We normalise the param here so both /username/slug and /@username/slug work correctly.
import type { Metadata } from 'next'
import { getModel, getActorJson } from '@built/client'
import { baseUrl } from '@/lib/sdk'
import { getSessionToken } from '@/lib/auth'
import { auth } from '@/auth'
import { ModelDetailClient } from './client'

interface PageProps {
  params: Promise<{ username: string; slug: string }>
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { username: rawUsername, slug } = await params
  const username = rawUsername.replace(/^@/, '')

  try {
    const { data: model } = await getModel(baseUrl, username, slug)
    if (!model) return { title: 'Model — Built' }
    const name = String(model.name ?? slug)
    const description = String(model.description ?? '')
    const thumbnailUrl = model.thumbnail_url ? String(model.thumbnail_url) : undefined

    return {
      title: `${name} — Built`,
      description: description || undefined,
      openGraph: {
        title: `${name} — Built`,
        description: description || undefined,
        type: 'article',
        images: thumbnailUrl ? [{ url: thumbnailUrl }] : [],
      },
      twitter: {
        card: 'summary_large_image',
      },
    }
  } catch {
    return { title: 'Model — Built' }
  }
}

export default async function ModelDetailPage({ params }: PageProps) {
  const { username: rawUsername, slug } = await params
  const username = rawUsername.replace(/^@/, '')

  let initialModel: unknown = null
  let initialActor: unknown = null

  const token = await getSessionToken()
  const session = await auth()
  const builderUsername = session?.builtUsername ?? session?.user?.name ?? undefined

  try {
    const { data } = await getModel(baseUrl, username, slug)
    initialModel = data ?? null
  } catch {
    // Backend unreachable at build time — client will refetch
  }

  try {
    const { data } = await getActorJson(username, baseUrl)
    initialActor = data ?? null
  } catch {
    // Backend unreachable at build time — client will refetch
  }

  // JSON-LD structured data
  const model = initialModel as Record<string, unknown> | null
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': '3DModel',
    name: model?.name ?? slug,
    description: model?.description ?? undefined,
    license: model?.license
      ? `https://spdx.org/licenses/${model.license}.html`
      : undefined,
    creator: {
      '@type': 'Person',
      name: model?.author ?? username,
    },
    encodingFormat: 'model/x-freecad',
    contentUrl: model?.file_url ?? undefined,
    thumbnailUrl: model?.thumbnail_url ?? undefined,
  }

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <ModelDetailClient
        username={username}
        slug={slug}
        initialModel={initialModel}
        initialActor={initialActor}
        token={token}
        builderUsername={builderUsername}
      />
    </>
  )
}
