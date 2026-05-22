// use client: TanStack Query hooks
"use client"

import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef, useState, useCallback, useEffect } from 'react'
import { getTimelineHome, getTimelineLocal, getTimelineFederated } from '@/lib/sdk'

// ---------------------------------------------------------------------------
// Shared timeline item type (exported so client.tsx can import it)
// ---------------------------------------------------------------------------

export interface InlineCommentData {
  id: string
  author_username: string
  author_display_name: string
  content_html: string
  published_at: string
  is_remote: boolean
}

export interface TimelineItem {
  type: string
  actor_username: string
  actor_display_name: string
  actor_avatar_url: string | null
  model_slug: string
  model_title: string
  model_format: string
  model_thumbnail_url: string | null
  model_license: string
  build_photo_url: string | null
  build_notes: string | null
  build_machine: string | null
  build_material: string | null
  published_at: string
  is_remote?: boolean
  model_author_username?: string | null
  derived_from_url?: string | null
  is_remix?: boolean | null
  liked_by_viewer?: boolean
  pinned_by_viewer?: boolean
  boosted_by_viewer?: boolean
  target_username?: string
  target_display_name?: string
  comment_content?: string
  collection_slug?: string
  collection_name?: string
  collection_owner_username?: string
  boosted_actor_username?: string
  boosted_model_slug?: string
  // AP URI of the primary object — used as inReplyTo when posting comments
  note_id?: string | null
  // First 3 comments pre-loaded by the timeline endpoint
  inline_comments?: InlineCommentData[]
}

export type TimelineTab = 'home' | 'local' | 'federated'

// ---------------------------------------------------------------------------
// Normalise raw SDK response → TimelineItem[]
// ---------------------------------------------------------------------------

export function normalizeItems(data: unknown): TimelineItem[] {
  if (!data || typeof data !== 'object') return []
  const payload = 'data' in (data as object)
    ? (data as { data: unknown }).data
    : data
  if (!payload || typeof payload !== 'object') return []
  const p = payload as Record<string, unknown>
  const arr = p.items ?? p.orderedItems
  return Array.isArray(arr) ? (arr as TimelineItem[]) : []
}

// ---------------------------------------------------------------------------
// Stable item identity key: published_at + actor + slug
// ---------------------------------------------------------------------------

function itemKey(item: TimelineItem): string {
  return `${item.published_at}::${item.type}::${item.actor_username}::${item.model_slug ?? ''}`
}

// ---------------------------------------------------------------------------
// Query keys
// ---------------------------------------------------------------------------

export const timelineKeys = {
  home: (username: string) => ['timeline', 'home', username] as const,
  local: () => ['timeline', 'local'] as const,
  federated: () => ['timeline', 'federated'] as const,
}

// Background poll interval — imperceptible latency for a CAD activity feed.
const POLL_MS = 10_000

// ---------------------------------------------------------------------------
// Base hooks (unchanged API, new refetchInterval)
// ---------------------------------------------------------------------------

export function useTimelineHome(
  username: string,
  options?: { initialData?: unknown },
) {
  return useQuery({
    queryKey: timelineKeys.home(username),
    queryFn: () => getTimelineHome(),
    initialData: options?.initialData as ReturnType<typeof useQuery>['data'],
    enabled: !!username,
    staleTime: POLL_MS,
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: false,
    structuralSharing: false,
  })
}

export function useTimelineLocal(options?: { initialData?: unknown }) {
  return useQuery({
    queryKey: timelineKeys.local(),
    queryFn: () => getTimelineLocal(),
    initialData: options?.initialData as ReturnType<typeof useQuery>['data'],
    staleTime: POLL_MS,
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: false,
    structuralSharing: false,
  })
}

export function useTimelineFederated(options?: { initialData?: unknown }) {
  return useQuery({
    queryKey: timelineKeys.federated(),
    queryFn: () => getTimelineFederated(),
    initialData: options?.initialData as ReturnType<typeof useQuery>['data'],
    staleTime: POLL_MS,
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: false,
    structuralSharing: false,
  })
}

// ---------------------------------------------------------------------------
// useTimelineFeed — composite hook with diff-and-pending logic
// ---------------------------------------------------------------------------

export interface TimelineFeedResult {
  /** Items currently visible in the feed (user-accepted). */
  items: TimelineItem[]
  /** Count of new items held back, waiting for user to accept. */
  pendingCount: number
  /**
   * Accept pending items — prepend them to the visible feed.
   * Call this when the user taps the "N new items" banner.
   */
  acceptPending: () => void
  /**
   * Trigger an immediate refetch AND bypass the diff so the result
   * goes directly into the visible feed. Use after the current user
   * posts something (note, comment, boost) so it appears instantly.
   */
  flushNow: () => void
  isLoading: boolean
  isError: boolean
  refetch: () => void
}

export function useTimelineFeed(
  mode: TimelineTab,
  actorUsername: string,
): TimelineFeedResult {
  const queryClient = useQueryClient()

  const homeQuery = useTimelineHome(actorUsername)
  const localQuery = useTimelineLocal()
  const fedQuery = useTimelineFederated()

  const activeQuery =
    mode === 'home' ? homeQuery :
    mode === 'local' ? localQuery :
    fedQuery

  // The items currently shown in the feed (user-accepted view)
  const [visibleItems, setVisibleItems] = useState<TimelineItem[]>([])
  // Items that arrived from a background poll but haven't been accepted yet
  const [pendingItems, setPendingItems] = useState<TimelineItem[]>([])

  // Track the key-set of what's currently visible so we can diff efficiently
  const visibleKeysRef = useRef<Set<string>>(new Set())
  // True until the first successful load
  const isFirstLoadRef = useRef(true)
  // Track the mode so we can reset on tab switch
  const prevModeRef = useRef<TimelineTab>(mode)
  // When true, the NEXT data update bypasses diff and goes straight to visibleItems
  const flushOnNextRef = useRef(false)

  // Reset when the user switches tabs
  useEffect(() => {
    if (prevModeRef.current !== mode) {
      prevModeRef.current = mode
      isFirstLoadRef.current = true
      setPendingItems([])
      visibleKeysRef.current = new Set()
      setVisibleItems([])
    }
  }, [mode])

  // Diff incoming data against visible set
  useEffect(() => {
    if (!activeQuery.data) return
    const fresh = normalizeItems(activeQuery.data)
    if (!fresh.length) return

    if (isFirstLoadRef.current || flushOnNextRef.current) {
      // First load OR user just posted — show everything immediately
      flushOnNextRef.current = false
      isFirstLoadRef.current = false
      setVisibleItems(fresh)
      visibleKeysRef.current = new Set(fresh.map(itemKey))
      setPendingItems([])
      return
    }

    // Background poll: find items not yet in the visible set
    const newOnes = fresh.filter(item => !visibleKeysRef.current.has(itemKey(item)))

    if (newOnes.length > 0) {
      setPendingItems(prev => {
        const existingPendingKeys = new Set(prev.map(itemKey))
        const trulyNew = newOnes.filter(i => !existingPendingKeys.has(itemKey(i)))
        return [...trulyNew, ...prev]
      })
    }

    // Merge updated inline_comments into existing visible items in-place.
    // This ensures replies posted by others appear without requiring the user
    // to accept a "N new items" banner for content that belongs to an existing card.
    const freshByKey = new Map(fresh.map(i => [itemKey(i), i]))
    setVisibleItems(prev => {
      let changed = false
      const updated = prev.map(item => {
        const freshVersion = freshByKey.get(itemKey(item))
        if (!freshVersion) return item
        const prevCount = item.inline_comments?.length ?? 0
        const freshCount = freshVersion.inline_comments?.length ?? 0
        if (freshCount !== prevCount) {
          changed = true
          return { ...item, inline_comments: freshVersion.inline_comments }
        }
        return item
      })
      return changed ? updated : prev
    })
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeQuery.data])

  // Accept pending items — prepend into visible feed
  const acceptPending = useCallback(() => {
    setPendingItems(prev => {
      if (!prev.length) return prev
      setVisibleItems(vis => {
        const combined = [...prev, ...vis]
        visibleKeysRef.current = new Set(combined.map(itemKey))
        return combined
      })
      return []
    })
  }, [])

  const refetch = useCallback(() => {
    void queryClient.refetchQueries({ queryKey: ['timeline', mode], type: 'active' })
  }, [queryClient, mode])

  // Immediately refetch and show results — bypasses the diff/pending logic.
  // Use after the current user posts something so it appears without the banner.
  const flushNow = useCallback(() => {
    flushOnNextRef.current = true
    void queryClient.refetchQueries({ queryKey: ['timeline'], type: 'active' })
  }, [queryClient])

  return {
    items: visibleItems,
    pendingCount: pendingItems.length,
    acceptPending,
    flushNow,
    isLoading: activeQuery.isLoading && visibleItems.length === 0,
    isError: activeQuery.isError,
    refetch,
  }
}
