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
  let parentDescription = ''
  let parentVersion = 1
  let parentTags: string[] = []
  let parentFormat = 'FCStd'
  let parentFileSize = 0
  let parentContentHash = ''

  try {
    const { data } = await getModel(username, slug)
    if (data) {
      const d = data as Record<string, unknown>
      parentName = String(d.name ?? slug)
      parentLicense = String(d.license ?? 'CC-BY-SA-4.0')
      parentDescription = String(d.description ?? '')
      parentVersion = Number(d.version ?? 1)
      parentFormat = String(d.format ?? 'FCStd')
      parentFileSize = Number(d.file_size ?? 0)
      parentContentHash = String(d.content_hash ?? '')
      if (Array.isArray(d.tags)) parentTags = (d.tags as unknown[]).map(String)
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
      parentDescription={parentDescription}
      parentVersion={parentVersion}
      parentTags={parentTags}
      parentFormat={parentFormat}
      parentFileSize={parentFileSize}
      parentContentHash={parentContentHash}
      token={token}
      builderUsername={builderUsername}
    />
  )
}
