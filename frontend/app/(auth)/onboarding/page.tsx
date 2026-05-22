import { auth } from '@/auth'
import { redirect } from 'next/navigation'
import { getSessionToken } from '@/lib/auth'
import { getSuggestionsFollow } from '@/lib/sdk'
import { ROUTES } from '@/lib/constants'
import { OnboardingClient } from './client'
import type { Metadata } from 'next'

export const metadata: Metadata = {
  title: 'Welcome to Built',
  description: 'Set up your account.',
  robots: { index: false },
}

export default async function OnboardingPage() {
  const session = await auth()
  if (!session?.user) redirect(ROUTES.signin)

  const token = await getSessionToken()

  let suggestions: unknown[] = []
  try {
    const { data } = await getSuggestionsFollow({ intent: 'design' })
    if (data && typeof data === 'object') {
      const d = data as Record<string, unknown>
      const arr = d.suggestions ?? d.actors
      if (Array.isArray(arr)) suggestions = arr
    }
  } catch {
    // Backend unreachable — client will show empty suggestions
  }

  return <OnboardingClient suggestions={suggestions} token={token ?? ''} />
}
