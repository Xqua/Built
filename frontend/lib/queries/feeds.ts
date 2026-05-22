// use client: TanStack Query hooks
"use client"

import { useQuery } from '@tanstack/react-query'
import { getBuildsRecent, getSuggestionsFollow, getTagsTrending } from '@/lib/sdk'
import type { BuildsRecentOptions, FollowSuggestionsOptions, TrendingTagsOptions } from '@/lib/sdk'

export const feedKeys = {
  buildsRecent: (options: BuildsRecentOptions) => ['feeds', 'builds', 'recent', options] as const,
  followSuggestions: (options: FollowSuggestionsOptions) =>
    ['feeds', 'suggestions', 'follow', options] as const,
  tagsTrending: (options: TrendingTagsOptions) => ['feeds', 'tags', 'trending', options] as const,
}

export function useBuildsRecent(
  options: BuildsRecentOptions = {},
  queryOptions?: { initialData?: unknown },
) {
  return useQuery({
    queryKey: feedKeys.buildsRecent(options),
    queryFn: () => getBuildsRecent(options),
    initialData: queryOptions?.initialData as ReturnType<typeof useQuery>['data'],
  })
}

export function useFollowSuggestions(
  options: FollowSuggestionsOptions = {},
  queryOptions?: { initialData?: unknown },
) {
  return useQuery({
    queryKey: feedKeys.followSuggestions(options),
    queryFn: () => getSuggestionsFollow(options),
    initialData: queryOptions?.initialData as ReturnType<typeof useQuery>['data'],
  })
}

export function useTagsTrending(
  options: TrendingTagsOptions = {},
  queryOptions?: { initialData?: unknown },
) {
  return useQuery({
    queryKey: feedKeys.tagsTrending(options),
    queryFn: () => getTagsTrending(options),
    initialData: queryOptions?.initialData as ReturnType<typeof useQuery>['data'],
  })
}
