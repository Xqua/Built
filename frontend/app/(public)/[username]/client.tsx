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
  return items as unknown[]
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

  const displayName = String(actor.name ?? actor.preferredUsername ?? username)
  const bio = String(actor.summary ?? '')
  const avatarUrl =
    typeof actor.icon === 'object' && actor.icon !== null
      ? String((actor.icon as Record<string, unknown>).url ?? '')
      : ''

  const followersCount = Number(actor.followers_count ?? 0)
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
