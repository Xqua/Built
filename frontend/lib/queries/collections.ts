// use client: TanStack Query hooks
"use client"

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  addModelToCollection,
  browseCollections,
  createCollection,
  getCollection,
  listActorCollections,
  removeModelFromCollection,
} from '@/lib/sdk'
import type {
  AddModelToCollectionBody,
  Collection,
  CollectionList,
  CreateCollectionBody,
} from '@/lib/sdk'

export const collectionKeys = {
  all: ['collections'] as const,
  browse: (q?: string) => ['collections', 'browse', q ?? ''] as const,
  byActor: (username: string) => ['collections', 'actor', username] as const,
  detail: (username: string, slug: string) => ['collections', username, slug] as const,
}

export function useBrowseCollections(query?: string, limit = 20) {
  return useQuery({
    queryKey: collectionKeys.browse(query),
    queryFn: () => browseCollections(query, limit),
  })
}

export function useCollection(
  username: string,
  slug: string,
  options?: { initialData?: unknown },
) {
  return useQuery({
    queryKey: collectionKeys.detail(username, slug),
    queryFn: () => getCollection(username, slug),
    initialData: options?.initialData as ReturnType<typeof useQuery>['data'],
  })
}

export function useActorCollections(username: string) {
  return useQuery({
    queryKey: collectionKeys.byActor(username),
    queryFn: () => listActorCollections(username),
    enabled: !!username,
  })
}

export function extractCollectionList(data: unknown): Collection[] {
  if (!data) return []
  const d = data as { data?: CollectionList | Collection[] } | CollectionList | Collection[]
  const payload = 'data' in (d as object) ? (d as { data: unknown }).data : d
  if (Array.isArray(payload)) return payload as Collection[]
  if (payload && typeof payload === 'object' && 'collections' in (payload as object)) {
    return ((payload as CollectionList).collections) ?? []
  }
  return []
}

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

export function useCreateCollection() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      username,
      body,
      token,
    }: {
      username: string
      body: CreateCollectionBody
      token: string
    }) => createCollection(username, body, token),
    onSuccess: (_data, { username }) => {
      void queryClient.invalidateQueries({ queryKey: collectionKeys.byActor(username) })
      void queryClient.invalidateQueries({ queryKey: collectionKeys.browse() })
    },
  })
}

export function useAddModelToCollection() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      username,
      collectionSlug,
      body,
      token,
    }: {
      username: string
      collectionSlug: string
      body: AddModelToCollectionBody
      token: string
    }) => addModelToCollection(username, collectionSlug, body, token),
    onSuccess: (_data, { username, collectionSlug }) => {
      void queryClient.invalidateQueries({
        queryKey: collectionKeys.detail(username, collectionSlug),
      })
    },
  })
}

export function useRemoveModelFromCollection() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      username,
      collectionSlug,
      modelAuthor,
      modelSlug,
      token,
    }: {
      username: string
      collectionSlug: string
      modelAuthor: string
      modelSlug: string
      token: string
    }) => removeModelFromCollection(username, collectionSlug, modelAuthor, modelSlug, token),
    onSuccess: (_data, { username, collectionSlug }) => {
      void queryClient.invalidateQueries({
        queryKey: collectionKeys.detail(username, collectionSlug),
      })
    },
  })
}
