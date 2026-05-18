import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getModel } from '@/lib/sdk'
import { getSessionToken } from '@/lib/auth'
import { auth } from '@/auth'
import { RemixClient } from './client'

export const metadata: Metadata = {
  title: 'Remix model',
  robots: { index: false },
}

interface PageProps {
  params: Promise<{ username: string; slug: string }>
}

export default async function RemixPage({ params }: PageProps) {
  const { username: rawUsername, slug } = await params
  const username = rawUsername.replace(/^@/, '')

  const token = await getSessionToken()
  if (!token) {
    redirect('/auth/signin')
  }

  const session = await auth()
  const builderUsername = session?.builtUsername ?? session?.user?.name ?? ''

  let parentName = slug
  let parentLicense = 'CC-BY-SA-4.0'

  try {
    const { data } = await getModel(username, slug)
    if (data) {
      parentName = String(data.name ?? slug)
      parentLicense = String(data.license ?? 'CC-BY-SA-4.0')
    }
  } catch {
    // Backend unreachable — proceed with fallback values
  }

  return (
    <RemixClient
      parentUsername={username}
      parentSlug={slug}
      parentName={parentName}
      parentLicense={parentLicense}
      token={token}
      builderUsername={builderUsername}
    />
  )
}
