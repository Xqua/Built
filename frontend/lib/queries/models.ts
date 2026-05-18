// use client: TanStack Query hooks
"use client"

import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { getModel, createModel } from '@/lib/sdk'

export const modelKeys = {
  all: ['models'] as const,
  detail: (username: string, slug: string) => ['models', username, slug] as const,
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

export interface PublishInput {
  file: File
  name: string
  description?: string
  license: string
  tags?: string
  token: string
  username: string
}

export function usePublishModel() {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: ({ file, name, description, license, tags, token, username }: PublishInput) => {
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
        },
        token,
      )
    },
    onSuccess: (_data, { username }) => {
      queryClient.invalidateQueries({ queryKey: modelKeys.byActor(username) })
    },
  })
}
