// use client: TanStack Query hooks
"use client"

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { getModel, getModelBuilds, createModel, submitBuilt, pinModel, createRemix } from '@/lib/sdk'
import type { BuiltActivity } from '@/lib/sdk'

export const modelKeys = {
  all: ['models'] as const,
  detail: (username: string, slug: string) => ['models', username, slug] as const,
  builds: (username: string, slug: string) => ['models', username, slug, 'builds'] as const,
  byActor: (username: string) => ['models', 'actor', username] as const,
}

export function useModel(
  username: string,
  slug: string,
  options?: { initialData?: unknown },
) {
  return useQuery({
    queryKey: modelKeys.detail(username, slug),
    queryFn: () => getModel(username, slug),
    initialData: options?.initialData as ReturnType<typeof useQuery>['data'],
  })
}

export function useModelBuilds(username: string, slug: string) {
  return useQuery({
    queryKey: modelKeys.builds(username, slug),
    queryFn: () => getModelBuilds(username, slug),
  })
}

export interface PublishInput {
  file: File
  name: string
  description?: string
  license: string
  tags?: string
  token: string
  username: string
  thumbnail?: Blob
}

export function usePublishModel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ file, name, description, license, tags, token, username, thumbnail }: PublishInput) => {
      return createModel(
        username,
        {
          // The createModel bodySerializer converts File → Blob in FormData.
          // The schema type for `file` is `string | null` but the actual runtime
          // value passed to the serializer is a File (Blob). Cast via unknown.
          file: file as unknown as string,
          name,
          description: description ?? '',
          license,
          format: 'FCStd',
          tags: tags ?? '',
          thumbnail: thumbnail as unknown as string | undefined,
        },
        token,
      )
    },
    onSuccess: (_data, { username }) => {
      queryClient.invalidateQueries({ queryKey: modelKeys.byActor(username) })
    },
  })
}

export interface BuiltInput {
  authorUsername: string
  modelSlug: string
  material?: string
  machine?: string
  notes?: string
  token: string
}

export function useBuiltModel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ authorUsername, modelSlug, material, machine, notes, token }: BuiltInput) => {
      // BuiltActivity is the AP envelope — server accepts a simple REST body too.
      // Cast as BuiltActivity to satisfy the SDK type while passing minimal fields.
      const body = { material, machine, notes } as unknown as BuiltActivity
      return submitBuilt(authorUsername, modelSlug, body, token)
    },
    onSuccess: (_data, { authorUsername, modelSlug }) => {
      queryClient.invalidateQueries({ queryKey: modelKeys.detail(authorUsername, modelSlug) })
      queryClient.invalidateQueries({ queryKey: modelKeys.byActor(authorUsername) })
    },
  })
}

export interface PinInput {
  authorUsername: string
  modelSlug: string
  token: string
}

export function usePinModel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ authorUsername, modelSlug, token }: PinInput) =>
      pinModel(authorUsername, modelSlug, token),
    onSuccess: (_data, { authorUsername, modelSlug }) => {
      queryClient.invalidateQueries({ queryKey: modelKeys.detail(authorUsername, modelSlug) })
    },
  })
}

export interface RemixInput {
  parentUsername: string
  parentSlug: string
  file: File
  name: string
  description?: string
  license: string
  tags?: string
  builderUsername: string
  token: string
}

export function useRemixModel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({
      parentUsername,
      parentSlug,
      file,
      name,
      description,
      license,
      tags,
      builderUsername,
      token,
    }: RemixInput) => {
      return createRemix(
        parentUsername,
        parentSlug,
        {
          file: file as unknown as string,
          body: {
            name,
            description: description ?? '',
            license,
            format: 'FCStd',
            tags: tags ?? '',
          },
        } as Parameters<typeof createRemix>[2],
        token,
      )
    },
    onSuccess: (_data, { builderUsername }) => {
      queryClient.invalidateQueries({ queryKey: modelKeys.byActor(builderUsername) })
    },
  })
}
