// Route: /collections — browse all collections
import type { Metadata } from 'next'
import { browseCollections } from '@/lib/sdk'
import { getSessionToken } from '@/lib/auth'
import { auth } from '@/auth'
import { CollectionsBrowseClient } from './client'
import { copy } from '@/lib/copy'

export const metadata: Metadata = {
  title: 'Collections — Built',
  description: copy.collections.browseSubtitle,
  openGraph: {
    title: 'Collections — Built',
    description: copy.collections.browseSubtitle,
    type: 'website',
    images: [],
  },
}

export default async function CollectionsPage() {
  const token = await getSessionToken()
  const session = await auth()
  const viewerUsername = session?.builtUsername ?? session?.user?.name ?? undefined

  let initialItems: unknown = null
  try {
    const { data } = await browseCollections(undefined, 20)
    initialItems = data
  } catch {
    // Backend unreachable — client will handle
  }

  return (
    <CollectionsBrowseClient
      initialItems={initialItems}
      token={token}
      viewerUsername={viewerUsername}
    />
  )
}
