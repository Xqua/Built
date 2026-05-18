// use client: TanStack Query hooks
"use client"

import { useQuery } from '@tanstack/react-query'
import { searchModels } from '@built/client'
import type { SearchOptions } from '@built/client'
import { baseUrl } from '@/lib/sdk'

export interface SearchParams {
  q: string
  format?: string
  license?: string
  page_size?: number
}

export const searchKeys = {
  results: (params: SearchParams) => ['search', params] as const,
}

export function useSearch(params: SearchParams, options?: { initialData?: unknown }) {
  return useQuery({
    queryKey: searchKeys.results(params),
    queryFn: () => {
      const opts: SearchOptions = {
        format: params.format,
        license: params.license,
        page_size: params.page_size ?? 20,
      }
      return searchModels(baseUrl, params.q, opts)
    },
    enabled: params.q.length > 0,
    initialData: options?.initialData as ReturnType<typeof useQuery>['data'],
  })
}
