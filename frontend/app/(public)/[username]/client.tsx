// use client: needs useState for follow button and tab interaction
"use client"

import { useActor, useActorOutbox } from '@/lib/queries/actors'
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar'
import { Separator } from '@/components/ui/separator'
import { TabsActorProfile, TabsActorProfileSkeleton } from '@/components/tabs/actors/profile'
import { ButtonActorFollow } from '@/components/buttons/actors/follow'
import { copy } from '@/lib/copy'

interface Props {
  username: string
  initialActor: unknown
  initialModels: unknown[]
  token: string | undefined
}

function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('')
}

function extractModelsFromOutbox(outbox: unknown): unknown[] {
  if (!outbox || typeof outbox !== 'object') return []
  const o = outbox as Record<string, unknown>
  const items = o.orderedItems ?? o.items
  if (!Array.isArray(items)) return []
  // AP outbox items are Create activities — extract the `object` (the model).
  // Also normalise AP model fields to the REST shape expected by CardModelSummary.
  return (items as unknown[]).map((item) => {
    if (!item || typeof item !== 'object') return item
    const act = item as Record<string, unknown>
    const obj =
      act.type === 'Create' && act.object && typeof act.object === 'object'
        ? (act.object as Record<string, unknown>)
        : act
    // AP model uses `attributedTo` URL; derive username from it.
    const attributedTo = typeof obj.attributedTo === 'string' ? obj.attributedTo : ''
    const apAuthor = attributedTo.split('/').pop() ?? ''
    // AP model has `url` like http://host/users/username/slug; derive slug.
    const urlStr = typeof obj.url === 'string' ? obj.url : ''
    const apSlug = urlStr.split('/').pop() ?? ''
    return {
      ...obj,
      // Normalise to REST field names for CardModelSummary
      name: obj.name ?? obj.summary,
      author: obj.author ?? apAuthor,
      slug: obj.slug ?? apSlug,
      url: obj.url,
    }
  })
}

export function ActorProfileClient({ username, initialActor, initialModels, token }: Props) {
  const { data: actorData, isLoading: actorLoading } = useActor(username, {
    initialData: initialActor,
  })
  const { data: outboxData } = useActorOutbox(username, {
    initialData: { data: { orderedItems: initialModels } },
  })

  const actor =
    actorData && typeof actorData === 'object' && 'data' in (actorData as object)
      ? (actorData as { data: Record<string, unknown> }).data
      : (actorData as Record<string, unknown> | undefined)

  const outbox =
    outboxData && typeof outboxData === 'object' && 'data' in (outboxData as object)
      ? (outboxData as { data: unknown }).data
      : outboxData

  const models = extractModelsFromOutbox(outbox)

  if (actorLoading && !actor) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
        <TabsActorProfileSkeleton />
      </div>
    )
  }

  if (!actor) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-8">
        <p className="text-muted-foreground">Actor not found.</p>
      </div>
    )
  }

  // REST shape: display_name / bio / avatar_url / follower_count / following_count
  // AP shape (fallback): name / summary / icon.url / followers_count
  const displayName = String(actor.display_name ?? actor.name ?? actor.preferredUsername ?? username)
  const bio = String(actor.bio ?? actor.summary ?? '')
  const rawAvatarUrl = typeof actor.avatar_url === 'string' ? actor.avatar_url : null
  const apAvatarUrl =
    typeof actor.icon === 'object' && actor.icon !== null
      ? String((actor.icon as Record<string, unknown>).url ?? '')
      : ''
  const avatarUrl = rawAvatarUrl ?? apAvatarUrl

  const followersCount = Number(actor.follower_count ?? actor.followers_count ?? 0)
  const followingCount = Number(actor.following_count ?? 0)
  const actorUrl = String(actor.id ?? actor.url ?? `${process.env.NEXT_PUBLIC_BUILT_API_URL ?? 'http://localhost:8001'}/users/${username}`)
  const isFollowing = Boolean(actor.is_following ?? false)

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
      {/* Profile header */}
      <div className="flex items-start gap-4">
        <Avatar size="lg">
          {avatarUrl && <AvatarImage src={avatarUrl} alt={displayName} />}
          <AvatarFallback>{getInitials(displayName)}</AvatarFallback>
        </Avatar>

        <div className="flex-1 min-w-0 space-y-1">
          <h1 className="text-xl font-semibold leading-tight">{displayName}</h1>
          <p className="text-sm text-muted-foreground">@{username}</p>

          {bio && (
            <p className="text-sm text-foreground/80 mt-2">{bio}</p>
          )}

          <div className="flex items-center gap-4 text-sm text-muted-foreground mt-2">
            <span>{copy.actors.followers(followersCount)}</span>
            <span>{copy.actors.followingCount(followingCount)}</span>
          </div>
        </div>

        <ButtonActorFollow
          targetUsername={username}
          targetActorUrl={actorUrl}
          isFollowing={isFollowing}
          token={token}
        />
      </div>

      <Separator />

      {/* Tabs: Models / Builds / Pinned */}
      <TabsActorProfile
        username={username}
        models={models}
        buildActivities={[]}
        pinnedModels={[]}
      />
    </div>
  )
}
