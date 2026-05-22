// use client: needs interactivity + cache subscription
"use client"

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/button'
import { actorKeys, useFollowActor } from '@/lib/queries/actors'
import { copy } from '@/lib/copy'
import { ROUTES } from '@/lib/constants'

interface Props {
  targetUsername: string
  targetActorUrl: string
  /** Server-known follow state. Used as a fallback when the actor isn't in cache yet. */
  isFollowing?: boolean | null
  token: string | undefined
  /** Username of the logged-in viewer performing the follow. Required for the API call. */
  viewerUsername?: string
}

function extractFollowing(cached: unknown): boolean | null {
  if (!cached || typeof cached !== 'object') return null
  const c = cached as { data?: Record<string, unknown> } & Record<string, unknown>
  const inner = (c.data && typeof c.data === 'object' ? c.data : c) as Record<string, unknown>
  const v = inner.is_following
  return typeof v === 'boolean' ? v : null
}

/**
 * Single follow button used everywhere in the app. Subscribes to the target
 * actor's cache entry via `queryCache.subscribe()` — a true cache subscription
 * that doesn't create a duplicate query observer (which would conflict with
 * `useActor`'s observer and corrupt its queryFn for refetches).
 *
 * The mutation does an optimistic cache update so every instance of this
 * button for the same actor flips simultaneously.
 */
export function ButtonActorFollow({
  targetUsername,
  targetActorUrl,
  isFollowing,
  token,
  viewerUsername,
}: Props) {
  const queryClient = useQueryClient()
  const { mutate: follow, isPending } = useFollowActor()

  // Manual cache subscription — does NOT register a new useQuery observer.
  const queryKey = actorKeys.detail(targetUsername)
  const [cachedFollowing, setCachedFollowing] = useState<boolean | null>(() =>
    extractFollowing(queryClient.getQueryData(queryKey))
  )
  useEffect(() => {
    setCachedFollowing(extractFollowing(queryClient.getQueryData(queryKey)))
    const unsub = queryClient.getQueryCache().subscribe((event) => {
      const k = event.query.queryKey
      if (Array.isArray(k) && k[0] === 'actors' && k[1] === targetUsername && k.length === 2) {
        setCachedFollowing(extractFollowing(event.query.state.data))
      }
    })
    return unsub
  }, [queryClient, queryKey, targetUsername])

  // Instant feedback: while the mutation is pending, force "Following" even if
  // the cache hasn't propagated. After settle, cache takes over.
  const following = isPending || (cachedFollowing ?? isFollowing ?? false)

  if (!token) {
    return (
      <Button variant="outline" size="sm" nativeButton={false} render={<Link href={ROUTES.signin} />}>
        {copy.actors.follow}
      </Button>
    )
  }

  if (!viewerUsername) {
    return (
      <Button variant="outline" size="sm" disabled aria-label={copy.actors.follow}>
        {copy.actors.follow}
      </Button>
    )
  }

  return (
    <Button
      variant={following ? 'secondary' : 'outline'}
      size="sm"
      disabled={isPending || following}
      onClick={() => {
        if (isPending || following) return
        follow({
          actorUsername: viewerUsername,
          targetUsername,
          targetActorUrl,
          token,
        })
      }}
      aria-label={following ? copy.actors.unfollow : copy.actors.follow}
    >
      {following ? copy.actors.following : copy.actors.follow}
    </Button>
  )
}
