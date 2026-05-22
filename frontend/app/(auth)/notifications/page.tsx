import { auth } from '@/auth'
import { redirect } from 'next/navigation'
import { getSessionToken } from '@/lib/auth'
import { getNotifications } from '@/lib/sdk'
import { ROUTES } from '@/lib/constants'
import { NotificationsClient } from './client'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Notifications',
  description: 'Activity directed at you.',
  robots: { index: false },
}

export default async function NotificationsPage() {
  const session = await auth()
  if (!session?.user) redirect(ROUTES.signin)

  const token = await getSessionToken()
  if (!token) redirect(ROUTES.signin)

  let initialNotifications: unknown[] = []
  let unreadCount = 0

  try {
    const { data } = await getNotifications(token)
    if (data && typeof data === 'object') {
      const d = data as Record<string, unknown>
      const arr = d.notifications ?? d.items
      if (Array.isArray(arr)) initialNotifications = arr
      if (typeof d.unread_count === 'number') unreadCount = d.unread_count
    }
  } catch {
    // Backend unreachable — client will refetch
  }

  const actorHandle = session.builtUsername ?? session.user?.name ?? ''

  return (
    <NotificationsClient
      actorHandle={actorHandle}
      token={token}
      initialNotifications={initialNotifications}
      initialUnreadCount={unreadCount}
    />
  )
}
