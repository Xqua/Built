// Route: /@username — actor profile page
// URL convention: folder is [username]; '@' is stripped from params if present.
import type { Metadata } from 'next'
import { getActorJson, getOutbox } from '@/lib/sdk'
import { getSessionToken } from '@/lib/auth'
import { auth } from '@/auth'
import { ActorProfileClient } from './client'

interface PageProps {
  params: Promise<{ username: string }>
}

function extractModelsFromOutbox(outbox: unknown): unknown[] {
  if (!outbox || typeof outbox !== 'object') return []
  const o = outbox as Record<string, unknown>
  // ActivityPub outbox: orderedItems contains Create activities — extract the model object.
  const items = o.orderedItems ?? o.items
  if (!Array.isArray(items)) return []
  return (items as unknown[]).map((item) => {
    if (!item || typeof item !== 'object') return item
    const act = item as Record<string, unknown>
    const obj =
      act.type === 'Create' && act.object && typeof act.object === 'object'
        ? (act.object as Record<string, unknown>)
        : act
    const attributedTo = typeof obj.attributedTo === 'string' ? obj.attributedTo : ''
    const apAuthor = attributedTo.split('/').pop() ?? ''
    const urlStr = typeof obj.url === 'string' ? obj.url : ''
    const apSlug = urlStr.split('/').pop() ?? ''
    return {
      ...obj,
      name: obj.name ?? obj.summary,
      author: obj.author ?? apAuthor,
      slug: obj.slug ?? apSlug,
      url: obj.url,
    }
  })
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { username: rawUsername } = await params
  const username = decodeURIComponent(rawUsername).replace(/^@/, '')

  try {
    const { data: actor } = await getActorJson(username)
    if (!actor) return { title: `@${username} — Built` }

    const displayName = String(actor.name ?? actor.preferredUsername ?? username)
    const avatarUrl =
      typeof actor.icon === 'object' && actor.icon !== null
        ? String((actor.icon as Record<string, unknown>).url ?? '')
        : undefined

    return {
      title: `@${username} — Built`,
      description: String(actor.summary ?? `${displayName}'s models on Built`),
      openGraph: avatarUrl ? { images: [{ url: avatarUrl }] } : undefined,
    }
  } catch {
    return { title: `@${username} — Built` }
  }
}

export default async function ActorProfilePage({ params }: PageProps) {
  const { username: rawUsername } = await params
  const username = decodeURIComponent(rawUsername).replace(/^@/, '')

  let initialActor: unknown = null
  let initialModels: unknown[] = []

  const token = await getSessionToken()
  const session = await auth()
  const viewerUsername = session?.builtUsername ?? session?.user?.name ?? undefined

  try {
    const { data } = await getActorJson(username)
    initialActor = data ?? null
  } catch {
    // Backend unreachable at build time — client will refetch
  }

  try {
    const { data } = await getOutbox(username)
    initialModels = extractModelsFromOutbox(data)
  } catch {
    // Backend unreachable at build time — client will refetch
  }

  return (
    <ActorProfileClient
      username={username}
      initialActor={initialActor}
      initialModels={initialModels}
      token={token}
      viewerUsername={viewerUsername}
    />
  )
}
