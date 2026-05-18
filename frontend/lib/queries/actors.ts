// use client: TanStack Query hooks
"use client"

import { useQuery } from '@tanstack/react-query'
import { getActorJson, getOutbox, getFollowers, getBuiltList } from '@built/client'
import { baseUrl } from '@/lib/sdk'

export const actorKeys = {
  all: ['actors'] as const,
  detail: (username: string) => ['actors', username] as const,
  outbox: (username: string) => ['actors', username, 'outbox'] as const,
  followers: (username: string) => ['actors', username, 'followers'] as const,
  builtList: (username: string) => ['actors', username, 'built'] as const,
}

export function useActor(username: string, options?: { initialData?: unknown }) {
  return useQuery({
    queryKey: actorKeys.detail(username),
    queryFn: () => getActorJson(username, baseUrl),
    initialData: options?.initialData as ReturnType<typeof useQuery>['data'],
  })
}

export function useActorOutbox(username: string, options?: { initialData?: unknown }) {
  return useQuery({
    queryKey: actorKeys.outbox(username),
    queryFn: () => getOutbox(username, baseUrl),
    initialData: options?.initialData as ReturnType<typeof useQuery>['data'],
  })
}

export function useActorFollowers(username: string, options?: { initialData?: unknown }) {
  return useQuery({
    queryKey: actorKeys.followers(username),
    queryFn: () => getFollowers(username, baseUrl),
    initialData: options?.initialData as ReturnType<typeof useQuery>['data'],
  })
}

export function useActorBuiltList(username: string, options?: { initialData?: unknown }) {
  return useQuery({
    queryKey: actorKeys.builtList(username),
    queryFn: () => getBuiltList(username, baseUrl),
    initialData: options?.initialData as ReturnType<typeof useQuery>['data'],
  })
}
