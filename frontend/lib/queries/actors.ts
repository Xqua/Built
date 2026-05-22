// use client: TanStack Query hooks
"use client"

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  getActorJson,
  getOutbox,
  getFollowers,
  getBuiltList,
  followActor as followActorSdk,
  getPinnedList,
  completeOnboarding,
} from '@/lib/sdk'
import type { OnboardingRequest } from '@/lib/sdk'

export const actorKeys = {
  all: ['actors'] as const,
  detail: (username: string) => ['actors', username] as const,
  outbox: (username: string) => ['actors', username, 'outbox'] as const,
  followers: (username: string) => ['actors', username, 'followers'] as const,
  builtList: (username: string) => ['actors', username, 'built'] as const,
  pinnedList: (username: string) => ['actors', username, 'pinned'] as const,
}

/**
 * Fetches an actor's REST profile. The token is auto-resolved by the SDK from
 * the NextAuth session (server side) or the client-side token sync (browser),
 * so callers don't need to pass it explicitly.
 */
export function useActor(username: string, options?: { initialData?: unknown }) {
  // initialDataUpdatedAt + staleTime: prevents the hydration-race refetch
  // from firing before <SessionTokenSync> sets the client-side token, which
  // would otherwise clobber the SSR `is_following` with a null from an
  // unauth refetch. Mutation invalidations still refetch as normal.
  const hasInitial = options?.initialData !== undefined
  return useQuery({
    queryKey: actorKeys.detail(username),
    queryFn: () => getActorJson(username),
    initialData: options?.initialData as ReturnType<typeof useQuery>['data'],
    initialDataUpdatedAt: hasInitial ? Date.now() : undefined,
    staleTime: hasInitial ? 30_000 : 0,
  })
}

export function useActorOutbox(username: string, options?: { initialData?: unknown }) {
  return useQuery({
    queryKey: actorKeys.outbox(username),
    queryFn: () => getOutbox(username),
    initialData: options?.initialData as ReturnType<typeof useQuery>['data'],
  })
}

export function useActorFollowers(username: string, options?: { initialData?: unknown }) {
  return useQuery({
    queryKey: actorKeys.followers(username),
    queryFn: () => getFollowers(username),
    initialData: options?.initialData as ReturnType<typeof useQuery>['data'],
  })
}

export function useActorBuiltList(username: string, options?: { initialData?: unknown }) {
  return useQuery({
    queryKey: actorKeys.builtList(username),
    queryFn: () => getBuiltList(username),
    initialData: options?.initialData as ReturnType<typeof useQuery>['data'],
  })
}

export function useActorPinnedList(username: string) {
  return useQuery({
    queryKey: actorKeys.pinnedList(username),
    queryFn: () => getPinnedList(username),
  })
}

export function useTimeline(username: string, options?: { initialData?: unknown }) {
  return useQuery({
    queryKey: actorKeys.outbox(username),
    queryFn: () => getOutbox(username),
    initialData: options?.initialData as ReturnType<typeof useQuery>['data'],
  })
}

interface FollowInput {
  actorUsername: string
  targetUsername: string
  targetActorUrl: string
  token: string
}

// Single source of truth for the follow mutation.
// Performs an optimistic update on the target actor's cache entry so any
// component subscribed to that actor (profile page, maker cards, suggestion
// lists) flips to "Following" instantly, then reconciles with server state.
export function useFollowActor() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ actorUsername, targetActorUrl, token }: FollowInput) => {
      const { data, error } = await followActorSdk(actorUsername, targetActorUrl, token)
      if (error) throw new Error(typeof error === 'string' ? error : JSON.stringify(error))
      return data
    },
    onMutate: async ({ targetUsername }) => {
      await queryClient.cancelQueries({ queryKey: actorKeys.detail(targetUsername) })
      const previous = queryClient.getQueryData(actorKeys.detail(targetUsername))
      queryClient.setQueryData(actorKeys.detail(targetUsername), (old: unknown) => {
        // Empty cache (e.g. timeline suggestion, maker card with no prior useActor)
        // — seed a minimal entry so subscribers observe the optimistic state.
        if (!old || typeof old !== 'object') {
          return { data: { is_following: true } }
        }
        const wrapper = old as { data?: Record<string, unknown> } & Record<string, unknown>
        const isWrapped = !!wrapper.data && typeof wrapper.data === 'object'
        const inner = (isWrapped ? wrapper.data : wrapper) as Record<string, unknown>
        const patched = {
          ...inner,
          is_following: true,
          follower_count: typeof inner.follower_count === 'number' ? inner.follower_count + 1 : inner.follower_count,
        }
        return isWrapped ? { ...wrapper, data: patched } : patched
      })
      return { previous }
    },
    onError: (_err, { targetUsername }, ctx) => {
      if (ctx?.previous !== undefined) {
        queryClient.setQueryData(actorKeys.detail(targetUsername), ctx.previous)
      }
    },
    onSettled: (_data, _err, { actorUsername, targetUsername }) => {
      queryClient.invalidateQueries({ queryKey: actorKeys.detail(actorUsername) })
      queryClient.invalidateQueries({ queryKey: actorKeys.detail(targetUsername) })
    },
  })
}

interface CompleteOnboardingInput {
  body: OnboardingRequest
  token: string
}

export function useCompleteOnboarding() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async ({ body, token }: CompleteOnboardingInput) => {
      const { data, error } = await completeOnboarding(body, token)
      if (error) throw new Error(typeof error === 'string' ? error : JSON.stringify(error))
      return data
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: actorKeys.all })
    },
  })
}
