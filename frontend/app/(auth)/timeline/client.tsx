// use client: uses useQuery (TanStack Query hook)
"use client"

import Link from 'next/link'
import Image from 'next/image'
import { useTimeline } from '@/lib/queries/actors'
import { Skeleton } from '@/components/ui/skeleton'
import { Button } from '@/components/ui/button'
import { copy } from '@/lib/copy'
import { ROUTES } from '@/lib/constants'

// ---------------------------------------------------------------------------
// Activity card
// ---------------------------------------------------------------------------
interface ActivityItem {
  id: string
  type: string
  actor?: string
  object?: Record<string, unknown>
  published?: string
}

function activityLabel(type: string, modelName: string): string {
  const lower = type.toLowerCase()
  if (lower === 'built' || lower.includes('built')) return copy.timeline.builtActivity(modelName)
  if (lower === 'announce' || lower.includes('remix')) return copy.timeline.remixed(modelName)
  return copy.timeline.published(modelName)
}

function formatTimestamp(published: string | undefined): string {
  if (!published) return ''
  try {
    return new Date(published).toLocaleDateString('en', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    })
  } catch {
    return published
  }
}

interface ActivityCardProps {
  item: ActivityItem
  actorUsername: string
}

function ActivityCard({ item, actorUsername }: ActivityCardProps) {
  const obj = item.object ?? {}
  const modelName = String(obj.name ?? obj.id ?? 'a model')
  const modelSlug = String(obj.slug ?? (obj.url ? String(obj.url).split('/').pop() : '') ?? '')
  const thumbnailUrl = obj.thumbnail_url ? String(obj.thumbnail_url) : null
  const label = activityLabel(item.type, modelName)
  const timestamp = formatTimestamp(item.published)

  return (
    <div className="flex items-start gap-4 rounded-xl border border-border bg-card p-4">
      {/* Thumbnail */}
      <div className="relative size-14 shrink-0 overflow-hidden rounded-lg bg-muted">
        {thumbnailUrl ? (
          <Image
            src={thumbnailUrl}
            alt={modelName}
            fill
            className="object-cover"
          />
        ) : (
          <div className="size-full bg-muted" aria-hidden="true" />
        )}
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0 space-y-0.5">
        <p className="text-sm font-medium truncate">
          <span className="text-muted-foreground">@{actorUsername} </span>
          {label}
        </p>
        {modelSlug ? (
          <Link
            href={ROUTES.modelDetail(actorUsername, modelSlug)}
            className="text-xs text-muted-foreground hover:text-foreground transition-colors truncate block"
          >
            {modelName}
          </Link>
        ) : (
          <p className="text-xs text-muted-foreground truncate">{modelName}</p>
        )}
        {timestamp && (
          <p className="text-xs text-muted-foreground">{timestamp}</p>
        )}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Skeleton
// ---------------------------------------------------------------------------
function TimelineSkeleton() {
  return (
    <div className="space-y-3">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="flex items-start gap-4 rounded-xl border border-border p-4">
          <Skeleton className="size-14 rounded-lg shrink-0" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-4 w-3/4" />
            <Skeleton className="h-3 w-1/2" />
            <Skeleton className="h-3 w-1/4" />
          </div>
        </div>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main client component
// ---------------------------------------------------------------------------
interface Props {
  actorUsername: string
  initialOutbox: unknown
}

export function TimelineClient({ actorUsername, initialOutbox }: Props) {
  const {
    data: outboxData,
    isLoading,
    isError,
    refetch,
  } = useTimeline(actorUsername, { initialData: initialOutbox })

  if (isLoading && !outboxData) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-8 space-y-6">
        <h1 className="text-2xl font-semibold">{copy.timeline.title}</h1>
        <TimelineSkeleton />
      </div>
    )
  }

  if (isError) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-8 space-y-4">
        <h1 className="text-2xl font-semibold">{copy.timeline.title}</h1>
        <p className="text-sm text-muted-foreground">{copy.timeline.errorTitle}</p>
        <Button variant="outline" size="sm" onClick={() => refetch()}>
          {copy.common.tryAgain}
        </Button>
      </div>
    )
  }

  // Normalise outbox response
  const outbox =
    outboxData && typeof outboxData === 'object' && 'data' in (outboxData as object)
      ? (outboxData as { data: unknown }).data
      : outboxData

  const rawItems: unknown[] = (() => {
    if (!outbox || typeof outbox !== 'object') return []
    const o = outbox as Record<string, unknown>
    const items = o.orderedItems ?? o.items
    return Array.isArray(items) ? items : []
  })()

  const activities: ActivityItem[] = rawItems.map((item) => {
    const i = item as Record<string, unknown>
    const obj = i.object
    return {
      id: String(i.id ?? Math.random()),
      type: String(i.type ?? 'Create'),
      actor: String(i.actor ?? actorUsername),
      object: (obj && typeof obj === 'object' ? obj : { name: String(obj ?? '') }) as Record<string, unknown>,
      published: i.published ? String(i.published) : undefined,
    }
  })

  if (activities.length === 0) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-8 space-y-4">
        <h1 className="text-2xl font-semibold">{copy.timeline.title}</h1>
        <div className="rounded-xl border border-border p-8 text-center space-y-3">
          <p className="text-sm font-medium">{copy.timeline.emptyTitle}</p>
          <p className="text-sm text-muted-foreground">{copy.timeline.emptyMessage}</p>
          <Button size="sm" nativeButton={false} render={<Link href={ROUTES.search} />}>
            {copy.timeline.emptyAction}
          </Button>
        </div>
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-8 space-y-6">
      <h1 className="text-2xl font-semibold">{copy.timeline.title}</h1>
      <div className="space-y-3">
        {activities.map((item) => (
          <ActivityCard key={item.id} item={item} actorUsername={actorUsername} />
        ))}
      </div>
    </div>
  )
}
