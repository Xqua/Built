import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getSessionToken } from '@/lib/auth'
import { auth } from '@/auth'
import { PublishClient } from './client'

export const metadata: Metadata = {
  title: 'Publish model',
  robots: { index: false },
}

export default async function PublishPage() {
  const token = await getSessionToken()
  if (!token) {
    redirect('/auth/signin')
  }

  const session = await auth()
  const username = session?.builtUsername ?? session?.user?.name ?? ''

  return <PublishClient token={token} username={username} />
}
