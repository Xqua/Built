// use client: TanStack Query hooks
"use client"

import { useQuery } from '@tanstack/react-query'
import { baseUrl } from '@/lib/sdk'

export type SearchType = 'model' | 'actor' | 'build' | 'collection' | 'tag'

export interface SearchParams {
  q: string
  formats?: string[]
  licenses?: string[]
  page_size?: number
  has_builds?: boolean
  has_remixes?: boolean
  parametric?: boolean
  type?: SearchType
}

export const searchKeys = {
  results: (params: SearchParams) => ['search', params] as const,
}

function buildSearchUrl(params: SearchParams): string {
  const p = new URLSearchParams()
  const type = params.type ?? 'model'
  p.set('type', type)
  if (params.q) p.set('q', params.q)
  p.set('page_size', String(params.page_size ?? 20))
  if (type === 'model') {
    params.formats?.forEach(f => p.append('format', f))
    params.licenses?.forEach(l => p.append('license', l))
    if (params.parametric) p.set('parametric', 'true')
    if (params.has_builds) p.set('has_builds', 'true')
    if (params.has_remixes) p.set('has_remixes', 'true')
  }
  return `${baseUrl}/search?${p.toString()}`
}

async function fetchSearch(params: SearchParams): Promise<unknown> {
  const res = await fetch(buildSearchUrl(params), {
    headers: { Accept: 'application/json' },
  })
  if (!res.ok) throw new Error(`Search failed: ${res.status}`)
  return res.json()
}

export function useSearch(params: SearchParams, options?: { initialData?: unknown }) {
  return useQuery({
    queryKey: searchKeys.results(params),
    queryFn: () => fetchSearch(params),
    enabled: params.q.length > 0,
    initialData: options?.initialData as ReturnType<typeof useQuery>['data'],
  })
}
