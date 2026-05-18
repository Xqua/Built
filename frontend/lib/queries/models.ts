// use client: TanStack Query hooks
"use client"

import { useQuery } from '@tanstack/react-query'
import { getModel } from '@built/client'
import { baseUrl } from '@/lib/sdk'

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
    queryFn: () => getModel(baseUrl, username, slug),
    initialData: options?.initialData as ReturnType<typeof useQuery>['data'],
  })
}
