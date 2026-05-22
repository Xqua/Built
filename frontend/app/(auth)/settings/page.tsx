import { auth } from '@/auth'
import { redirect } from 'next/navigation'
import { getSessionToken } from '@/lib/auth'
import { getActorSettings } from '@/lib/sdk'
import { ROUTES } from '@/lib/constants'
import { SettingsClient } from './client'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Settings',
  description: 'Account and profile settings.',
  robots: { index: false },
}

export default async function SettingsPage() {
  const session = await auth()
  if (!session?.user) redirect(ROUTES.signin)

  const token = await getSessionToken()
  if (!token) redirect(ROUTES.signin)

  const username = session.builtUsername ?? session.user?.name ?? ''

  let initialSettings: unknown = null
  try {
    const { data } = await getActorSettings(username, token)
    initialSettings = data ?? null
  } catch {
    // Backend unreachable — client will refetch
  }

  return (
    <SettingsClient
      actorHandle={username}
      token={token}
      initialSettings={initialSettings}
    />
  )
}
