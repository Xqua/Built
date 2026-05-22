// use client: needs shadcn Tabs (Base UI controlled tabs), useQuery for collections
"use client"

import Image from 'next/image'
import Link from 'next/link'
import { CardModelSummary, CardModelSummarySkeleton } from '@/components/cards/models/summary'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { useActorCollections, extractCollectionList } from '@/lib/queries/collections'
import { CoverMosaic, MiniMosaic } from '@/components/cards/collections/cover'
import { copy } from '@/lib/copy'
import { ROUTES } from '@/lib/constants'
import type { Collection } from '@/lib/sdk'

type Tab = 'models' | 'builds' | 'pinned' | 'collections'

interface Props {
  username: string
  models: unknown[]
  buildActivities: unknown[]
  pinnedModels: unknown[]
}

// ---------------------------------------------------------------------------
// Collection card — inline since it's only used here
// ---------------------------------------------------------------------------
function CollectionCard({ collection, username }: { collection: Collection; username: string }) {
  return (
    <Link
      href={ROUTES.collectionDetail(username, collection.slug)}
      className="flex flex-col overflow-hidden rounded border border-rule bg-paper no-underline hover:border-ink-2 transition-colors"
    >
      <CoverMosaic
        thumbnails={collection.thumbnailUrls}
        className="border-b border-rule rounded-none"
      />
      <div className="p-3 flex flex-col gap-1.5">
        <h3 className="font-serif text-[17px] font-medium text-ink leading-snug line-clamp-2">
          {collection.name}
        </h3>
        {collection.description && (
          <p className="font-sans text-sm text-ink-3 line-clamp-2">{collection.description}</p>
        )}
        <p className="font-mono text-[11px] text-ink-3 mt-auto">
          {collection.modelCount} {collection.modelCount === 1 ? 'model' : 'models'}
        </p>
      </div>
    </Link>
  )
}

function CollectionCardSkeleton() {
  return (
    <div className="flex flex-col gap-2 rounded border border-rule bg-paper p-4">
      <Skeleton className="h-5 w-48" />
      <Skeleton className="h-4 w-full" />
      <Skeleton className="h-3 w-16 mt-auto" />
    </div>
  )
}

// ---------------------------------------------------------------------------
// Collections tab content
// ---------------------------------------------------------------------------
function CollectionsTab({ username }: { username: string }) {
  const { data, isLoading, isError, refetch } = useActorCollections(username)

  const collections = extractCollectionList(data)

  if (isLoading && collections.length === 0) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {[0, 1, 2].map((i) => <CollectionCardSkeleton key={i} />)}
      </div>
    )
  }

  if (isError) {
    return (
      <div className="py-8 text-center space-y-3">
        <p className="text-sm text-ink-3 font-mono">{copy.collections.errorMessage}</p>
        <button
          onClick={() => refetch()}
          className="font-sans text-sm text-ink border border-rule rounded-sm px-3 py-1 hover:bg-paper-2 transition-colors"
        >
          {copy.common.tryAgain}
        </button>
      </div>
    )
  }

  if (!isLoading && collections.length === 0) {
    return (
      <p className="text-sm text-ink-3">{copy.collections.browseEmpty}</p>
    )
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {collections.map((col) => (
        <CollectionCard key={col.slug} collection={col} username={username} />
      ))}
    </div>
  )
}

export function TabsActorProfile({ username, models, buildActivities, pinnedModels }: Props) {
  return (
    <Tabs defaultValue={"models" satisfies Tab} className="space-y-4">
      <TabsList className="w-full justify-start">
        <TabsTrigger value={"models" satisfies Tab} className="rounded-none px-4 py-2">
          {copy.tabs.models}
        </TabsTrigger>
        <TabsTrigger value={"builds" satisfies Tab} className="rounded-none px-4 py-2">
          {copy.tabs.builds}
        </TabsTrigger>
        <TabsTrigger value={"pinned" satisfies Tab} className="rounded-none px-4 py-2">
          {copy.tabs.pinned}
        </TabsTrigger>
        <TabsTrigger value={"collections" satisfies Tab} className="rounded-none px-4 py-2">
          {copy.collections.browseTitle}
        </TabsTrigger>
      </TabsList>

      <TabsContent value={"models" satisfies Tab}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {models.length === 0 ? (
            <p className="col-span-full text-sm text-ink-3">{copy.models.noModels}</p>
          ) : (
            models.map((model, i) => (
              <CardModelSummary key={i} model={model as Record<string, unknown>} />
            ))
          )}
        </div>
      </TabsContent>

      <TabsContent value={"builds" satisfies Tab}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {buildActivities.length === 0 ? (
            <p className="col-span-full text-sm text-ink-3">{copy.tabs.noBuilds}</p>
          ) : (
            buildActivities.map((activity, i) => (
              <BuildActivityCard key={i} activity={activity as Record<string, unknown>} />
            ))
          )}
        </div>
      </TabsContent>

      <TabsContent value={"pinned" satisfies Tab}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {pinnedModels.length === 0 ? (
            <p className="col-span-full text-sm text-ink-3">{copy.tabs.noPins}</p>
          ) : (
            pinnedModels.map((model, i) => (
              <CardModelSummary key={i} model={model as Record<string, unknown>} />
            ))
          )}
        </div>
      </TabsContent>

      <TabsContent value={"collections" satisfies Tab}>
        <CollectionsTab username={username} />
      </TabsContent>
    </Tabs>
  )
}

function extractLastSegment(url: string): string {
  return url.replace(/\/$/, '').split('/').at(-1) ?? ''
}

function BuildActivityCard({ activity }: { activity: Record<string, unknown> }) {
  // Handle both AP format (actor URL, object URL, photo) and REST format
  const rawActor = String(activity.actor_username ?? activity.actor ?? '')
  const actorUsername = rawActor.includes('/') ? extractLastSegment(rawActor) : rawActor

  const rawObject = String(activity.object ?? activity.model_slug ?? '')
  // AP object URL: .../users/{author}/{slug}/v/{n} — extract slug as at(-3) when at(-2)==='v'
  const objectSegments = rawObject.replace(/\/$/, '').split('/')
  const modelSlug = rawObject.includes('/')
    ? (objectSegments.at(-2) === 'v' ? objectSegments.at(-3) : objectSegments.at(-1)) ?? ''
    : rawObject

  const rawPhoto =
    typeof activity.photo_url === 'string' ? activity.photo_url :
    typeof activity.photo === 'string' ? activity.photo : null
  const photoUrl = rawPhoto

  const notes = typeof activity.notes === 'string' ? activity.notes : null
  const date =
    typeof activity.published === 'string'
      ? new Date(activity.published).toLocaleDateString()
      : ''

  return (
    <div className="rounded border border-rule overflow-hidden text-sm">
      {photoUrl ? (
        <div className="relative w-full aspect-video">
          <Image
            src={photoUrl}
            alt="Build photo"
            fill
            unoptimized
            className="object-cover"
          />
        </div>
      ) : (
        <div className="w-full aspect-video bg-paper-2 flex items-center justify-center text-ink-3 text-xs">
          No photo
        </div>
      )}
      <div className="p-3 space-y-1">
        {modelSlug && (
          <p className="font-medium truncate">
            {actorUsername ? `${actorUsername} built ` : ''}{modelSlug}
          </p>
        )}
        {notes && <p className="text-xs text-ink-3 line-clamp-2">{notes}</p>}
        {date && <p className="text-xs text-ink-3">{date}</p>}
      </div>
    </div>
  )
}

export function TabsActorProfileSkeleton() {
  return (
    <div className="space-y-4">
      <div className="flex border-b border-rule">
        {['Models', 'Builds', 'Pinned', 'Collections'].map((label) => (
          <div key={label} className="px-4 py-2">
            <div className="h-4 w-12 rounded bg-paper-2 animate-pulse" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <CardModelSummarySkeleton key={i} />
        ))}
      </div>
    </div>
  )
}
