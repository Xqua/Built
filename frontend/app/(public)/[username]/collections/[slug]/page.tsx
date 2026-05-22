// Route: /@username/collections/slug — collection detail page
import type { Metadata } from 'next'
import { getCollection } from '@/lib/sdk'
import { getSessionToken } from '@/lib/auth'
import { auth } from '@/auth'
import { CollectionDetailClient } from './client'

interface PageProps {
  params: Promise<{ username: string; slug: string }>
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { username: rawUsername, slug } = await params
  const username = rawUsername.replace(/^@/, '')

  try {
    const { data } = await getCollection(username, slug)
    return {
      title: `${data.name} — Built`,
      description: data.description || undefined,
      robots: { index: false },
      openGraph: {
        title: `${data.name} — Built`,
        description: data.description || undefined,
        type: 'article',
      },
    }
  } catch {
    return {
      title: 'Collection — Built',
      robots: { index: false },
    }
  }
}

export default async function CollectionDetailPage({ params }: PageProps) {
  const { username: rawUsername, slug } = await params
  const username = rawUsername.replace(/^@/, '')

  const token = await getSessionToken()
  const session = await auth()
  const viewerUsername = session?.builtUsername ?? session?.user?.name ?? undefined

  let initialCollection: unknown = null

  try {
    const { data } = await getCollection(username, slug)
    initialCollection = data
  } catch {
    // Backend unreachable or API not yet available — client will handle error state
  }

  return (
    <CollectionDetailClient
      username={username}
      slug={slug}
      initialCollection={initialCollection}
      token={token}
      viewerUsername={viewerUsername}
    />
  )
}
