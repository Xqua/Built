// Route: /collections/new — create collection composer (auth required)
import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getSessionToken } from '@/lib/auth'
import { auth } from '@/auth'
import { CreateCollectionClient } from './client'
import { copy } from '@/lib/copy'

export const metadata: Metadata = {
  title: 'New collection — Built',
  description: copy.collections.createSubtitle,
  robots: { index: false },
}

export default async function CreateCollectionPage() {
  const token = await getSessionToken()
  if (!token) redirect('/auth/signin')

  const session = await auth()
  const username = session?.builtUsername ?? session?.user?.name ?? ''
  if (!username) redirect('/auth/signin')

  return <CreateCollectionClient token={token} username={username} />
}
