import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getSessionToken } from '@/lib/auth'
import { getTimelineHome } from '@/lib/sdk'
import { auth } from '@/auth'
import { TimelineClient } from './client'

export const metadata: Metadata = {
  title: 'Timeline — Built',
  description: 'See recent activity from makers you follow.',
  robots: { index: false },
}

export default async function TimelinePage() {
  const token = await getSessionToken()
  if (!token) {
    redirect('/auth/signin')
  }

  const session = await auth()
  const actorUsername = session?.builtUsername ?? session?.user?.name ?? ''

  let initialOutbox: unknown = null

  if (token) {
    try {
      const { data } = await getTimelineHome(token)
      initialOutbox = data ?? null
    } catch {
      // Backend unreachable — client will refetch
    }
  }

  return (
    <TimelineClient
      actorUsername={actorUsername}
      initialOutbox={initialOutbox}
      token={token}
    />
  )
}
