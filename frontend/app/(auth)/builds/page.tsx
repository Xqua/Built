import type { Metadata } from 'next'
import { getBuildsRecent } from '@/lib/sdk'
import { BuildsClient } from './client'
import { auth } from '@/auth'

export const metadata: Metadata = {
  title: 'Builds — Built',
  description: 'Real photos of finished work from the community — printed, milled, cut, soldered.',
  robots: { index: false },
}

export default async function BuildsPage() {
  const session = await auth()
  const actorUsername = session?.builtUsername ?? session?.user?.name ?? ''

  let initialBuilds: unknown = null
  try {
    const { data } = await getBuildsRecent({ pageSize: 24 })
    initialBuilds = data ?? null
  } catch {
    // Backend unreachable — client will refetch
  }

  return (
    <BuildsClient
      actorUsername={actorUsername}
      initialBuilds={initialBuilds}
    />
  )
}
