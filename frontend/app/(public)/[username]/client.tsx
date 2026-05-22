// use client: needs useState for follow button and tab interaction
"use client"

import { useActor, useActorOutbox, useActorBuiltList, useActorPinnedList } from '@/lib/queries/actors'
import { CardActorHeader } from '@/components/cards/actors/header'
import { TabsActorProfile, TabsActorProfileSkeleton } from '@/components/tabs/actors/profile'
import { ButtonActorFollow } from '@/components/buttons/actors/follow'
import { Button } from '@/components/ui/button'
import { ROUTES } from '@/lib/constants'
import { INSTANCE } from '@/lib/constants'
import { copy } from '@/lib/copy'
import Link from 'next/link'

interface Props {
  username: string
  initialActor: unknown
  initialModels: unknown[]
  token: string | undefined
  viewerUsername?: string
}

function safeStr(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback
}
function safeNum(v: unknown, fallback = 0): number {
  return typeof v === 'number' ? v : fallback
}
function formatDate(iso: string | undefined): string {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleDateString('en', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  } catch {
    return iso
  }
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

export function ActorProfileClient({ username, initialActor, initialModels, token, viewerUsername }: Props) {
  const { data: actorData, isLoading: actorLoading } = useActor(username, {
    initialData: initialActor,
  })
  const { data: outboxData } = useActorOutbox(username, {
    initialData: { data: { orderedItems: initialModels } },
  })
  const { data: builtListData } = useActorBuiltList(username)
  const { data: pinnedListData } = useActorPinnedList(username)

  const actor =
    actorData && typeof actorData === 'object' && 'data' in (actorData as object)
      ? (actorData as { data: Record<string, unknown> }).data
      : (actorData as Record<string, unknown> | undefined)

  const outbox =
    outboxData && typeof outboxData === 'object' && 'data' in (outboxData as object)
      ? (outboxData as { data: unknown }).data
      : outboxData

  const models = extractModelsFromOutbox(outbox)

  function extractOrderedItems(wrapper: unknown): unknown[] {
    const payload =
      wrapper && typeof wrapper === 'object' && 'data' in (wrapper as object)
        ? (wrapper as { data: unknown }).data
        : wrapper
    if (!payload || typeof payload !== 'object') return []
    const p = payload as Record<string, unknown>
    const items = p.orderedItems ?? p.items
    return Array.isArray(items) ? items : []
  }

  const buildActivities = extractOrderedItems(builtListData)
  const pinnedModels = extractOrderedItems(pinnedListData)

  // ── Loading ──────────────────────────────────────────────────────
  if (actorLoading && !actor) {
    return (
      <div className="container-page py-8 space-y-6">
        <TabsActorProfileSkeleton />
      </div>
    )
  }

  // ── Not found ────────────────────────────────────────────────────
  if (!actor) {
    return (
      <div className="container-page py-8">
        <p className="text-ink-3">Actor not found.</p>
      </div>
    )
  }

  // ── Field extraction ─────────────────────────────────────────────
  // REST shape: display_name / bio / avatar_url / follower_count / following_count
  // AP shape (fallback): name / summary / icon.url / followers_count
  const actorDisplayName = safeStr(
    actor.display_name ?? actor.name ?? actor.preferredUsername,
    username,
  )
  const actorId = safeStr(actor.id ?? actor.url)
  const actorHandle = actorId
    ? (() => {
        try {
          return `@${username}@${new URL(actorId).hostname}`
        } catch {
          return `@${username}`
        }
      })()
    : `@${username}`
  const actorBio = safeStr(actor.bio ?? actor.summary ?? actor.description)
  const actorLocation = safeStr(
    (actor as Record<string, unknown>).location ??
    (actor as Record<string, unknown>)['vcard:locality'],
  )
  const actorJoined = formatDate(
    safeStr(actor.published ?? actor.created_at) || undefined,
  )
  const followerCount = safeNum(actor.follower_count ?? actor.followers_count)
  const followingCount = safeNum(actor.following_count)
  const modelCount = safeNum(actor.model_count ?? models.length)
  // build_count and remix_count are included in PersonREST from the backend
  const buildCount = safeNum(actor.build_count)
  const remixCount = safeNum(actor.remix_count)
  const collectionCount = safeNum((actor as Record<string, unknown>).collection_count)
  const actorUrl = safeStr(
    actor.id ?? actor.url,
    `${process.env.NEXT_PUBLIC_BUILT_API_URL ?? 'http://a.built.local:8080'}/users/${username}`,
  )
  const isRemote = actorId ? !actorId.includes(INSTANCE.domain) : false

  // is_following is included in PersonREST from the backend; falls back to false for unauthenticated views
  const isFollowing = Boolean(actor.is_following ?? false)

  // Own profile = the logged-in viewer is the actor being viewed
  const isOwnProfile =
    viewerUsername !== undefined &&
    (viewerUsername === username ||
     viewerUsername === safeStr(actor.username ?? actor.preferredUsername))

  // Profile links from actor data
  const rawLinks = actor.attachment ?? actor.links
  const profileLinks = Array.isArray(rawLinks)
    ? (rawLinks as unknown[]).filter(
        (l): l is Record<string, unknown> =>
          typeof l === 'object' && l !== null && typeof (l as Record<string, unknown>).value === 'string',
      )
    : []

  return (
    <div className="container-page py-10">
      {/* Profile masthead */}
      <CardActorHeader
        name={actorDisplayName}
        handle={actorHandle}
        bio={actorBio || undefined}
        remote={isRemote}
        location={actorLocation || undefined}
        joined={actorJoined !== '—' ? actorJoined : undefined}
        links={
          profileLinks.length > 0
            ? profileLinks.map((l, i) => (
                <a
                  key={i}
                  href={safeStr(l.value)}
                  className="text-ink-2 border-b border-rule-soft hover:text-ink hover:border-ink-2 no-underline text-[13px]"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  {safeStr(l.name ?? l.label, safeStr(l.value))}
                </a>
              ))
            : undefined
        }
        actions={
          <div className="flex flex-col gap-2.5 items-end">
            <div className="flex gap-2">
              {isOwnProfile ? (
                <Button
                  variant="secondary"
                  nativeButton={false}
                  render={<Link href={ROUTES.settings} />}
                >
                  Edit profile
                </Button>
              ) : (
                <ButtonActorFollow
                  targetUsername={username}
                  targetActorUrl={actorUrl}
                  isFollowing={isFollowing}
                  token={token}
                  viewerUsername={viewerUsername}
                />
              )}
              <Button variant="outline" aria-label={copy.nav.openMenu}>···</Button>
            </div>
          </div>
        }
        stats={[
          { value: modelCount, label: 'Models' },
          { value: buildCount, label: 'Builds' },
          { value: remixCount, label: 'Remixes' },
          { value: collectionCount, label: 'Collections' },
          { value: followerCount, label: followerCount === 1 ? 'Follower' : 'Followers' },
          { value: followingCount, label: 'Following' },
        ]}
      />

      {/* Tabs: Models / Builds / Pinned */}
      <div className="mt-8">
        <TabsActorProfile
          username={username}
          models={models}
          buildActivities={buildActivities}
          pinnedModels={pinnedModels}
        />
      </div>
    </div>
  )
}
