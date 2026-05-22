// uses useState for sort tab, TanStack Query for collection data
"use client"

import { useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { CommentThread } from '@/components/cards/activity/comment-thread'
import { Stat, StatGrid } from '@/components/ui/stat'
import { Eyebrow } from '@/components/ui/eyebrow'
import { Skeleton } from '@/components/ui/skeleton'
import { CollectionModelRow, CollectionModelRowSkeleton } from '@/components/cards/models/collection-row'
import { useCollection } from '@/lib/queries/collections'
import { copy } from '@/lib/copy'
import { ROUTES, INSTANCE } from '@/lib/constants'
import type { Collection } from '@/lib/sdk'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface Props {
  username: string
  slug: string
  initialCollection: unknown
  token: string | undefined | null
  viewerUsername: string | undefined
}

// ---------------------------------------------------------------------------
// Skeletons
// ---------------------------------------------------------------------------
function HeroSkeleton() {
  return (
    <div className="space-y-4 pt-8 pb-6 border-b border-rule">
      <Skeleton className="h-3 w-40" />
      <Skeleton className="h-12 w-80" />
      <Skeleton className="h-4 w-full max-w-lg" />
      <Skeleton className="h-4 w-3/4 max-w-md" />
      <div className="flex gap-8 pt-2">
        {[0, 1, 2].map((i) => (
          <div key={i} className="space-y-1.5">
            <Skeleton className="h-6 w-12" />
            <Skeleton className="h-3 w-16" />
          </div>
        ))}
      </div>
    </div>
  )
}

function ModelListSkeleton() {
  return (
    <div>
      {[0, 1, 2, 3].map((i) => (
        <CollectionModelRowSkeleton key={i} />
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Error state
// ---------------------------------------------------------------------------
function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="py-16 text-center space-y-4">
      <p className="font-mono text-sm text-ink-3">{copy.collections.errorMessage}</p>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        {copy.common.tryAgain}
      </Button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Empty state
// ---------------------------------------------------------------------------
function EmptyState() {
  return (
    <div className="py-12 text-center space-y-2">
      <p className="font-serif text-[20px] text-ink">{copy.collections.emptyTitle}</p>
      <p className="font-mono text-sm text-ink-3">{copy.collections.emptyBody}</p>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Breadcrumb bar
// ---------------------------------------------------------------------------
function Breadcrumb({ username, slug }: { username: string; slug: string }) {
  return (
    <div className="bg-paper-2 border-b border-rule">
      <div className="container-page flex items-center h-8 gap-1.5 font-mono text-[12px] text-ink-3">
        <Link href="/" className="hover:text-ink transition-colors">
          {INSTANCE.domain}
        </Link>
        <span className="text-ink-4">·</span>
        <Link
          href={ROUTES.actorProfile(username)}
          className="hover:text-ink transition-colors"
        >
          @{username}
        </Link>
        <span className="text-ink-4">·</span>
        <span className="text-ink">{slug}</span>
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Discussion section — uses CommentThread (same endpoint as models, by slug)
// ---------------------------------------------------------------------------
function DiscussionSection({
  ownerUsername,
  collectionSlug,
  token,
}: {
  ownerUsername: string
  collectionSlug: string
  token?: string | null
}) {
  return (
    <section className="pt-8 pb-6 border-t border-rule" aria-label={copy.collections.discussion}>
      <CommentThread
        modelUsername={ownerUsername}
        modelSlug={collectionSlug}
        token={token ?? undefined}
        heading={copy.collections.discussion}
      />
    </section>
  )
}

// ---------------------------------------------------------------------------
// Forks stub
// ---------------------------------------------------------------------------
function ForksSection() {
  return (
    <section className="pt-8 pb-6 border-t border-rule">
      <header className="mb-5">
        <h3 className="font-serif text-[20px] font-medium text-ink leading-tight">
          {copy.collections.forksTitle}
        </h3>
      </header>
      <p className="font-mono text-sm text-ink-3">No forks yet.</p>
    </section>
  )
}

// ---------------------------------------------------------------------------
// Loaded collection
// ---------------------------------------------------------------------------
function CollectionLoaded({
  collection,
  token,
}: {
  collection: Collection
  token: string | undefined | null
}) {
  const sortOptions = [
    { value: 'position', label: 'position' },
    { value: 'most-built', label: 'most built' },
    { value: 'recent', label: 'recent' },
  ]
  const [sort, setSort] = useState('position')

  const sorted = [...collection.models].sort((a, b) => {
    if (sort === 'most-built') return b.buildCount - a.buildCount
    return a.position - b.position
  })

  return (
    <>
      {/* Hero */}
      <section className="pt-8 pb-6 border-b border-rule">
        {/* Eyebrow */}
        <div className="flex items-center gap-2 mb-3">
          <Eyebrow>{copy.collections.eyebrow}</Eyebrow>
          <span className="text-ink-4 font-mono text-[11px]">·</span>
          <span className="font-mono text-[11px] text-ink-3">
            {copy.collections.by}{' '}
            <Link
              href={ROUTES.actorProfile(collection.ownerUsername)}
              className="text-ink-2 hover:text-ink transition-colors"
            >
              @{collection.ownerUsername}
            </Link>
          </span>
        </div>

        {/* Title */}
        <h1 className="font-serif text-[56px] font-medium leading-[1.02] tracking-tight text-ink mb-4">
          {collection.name}
        </h1>

        {/* Description */}
        {collection.description && (
          <p className="font-sans text-[17px] text-ink-2 leading-relaxed max-w-2xl mb-6">
            {collection.description}
          </p>
        )}

        {/* Stats */}
        <StatGrid cols={3} className="max-w-lg mb-6">
          <Stat value={collection.modelCount} label={copy.collections.statsModels} />
          <Stat value={collection.totalBuilds} label={copy.collections.statsBuilds} />
          <Stat value={collection.pinCount} label={copy.collections.statsPins} />
        </StatGrid>

        {/* Actions */}
        <div className="flex items-center gap-2">
          <Button
            variant="default"
            size="sm"
            aria-label={copy.collections.pin}
          >
            {copy.collections.pin}
          </Button>
          {!token && (
            <Button
              variant="outline"
              size="sm"
              nativeButton={false}
              render={<Link href={ROUTES.signin} />}
            >
              {copy.collections.follow}
            </Button>
          )}
          {token && (
            <Button
              variant="outline"
              size="sm"
              aria-label={copy.collections.follow}
            >
              {copy.collections.follow}
            </Button>
          )}
          <Button
            variant="outline"
            size="sm"
            aria-label={copy.collections.share}
          >
            {copy.collections.share}
          </Button>
        </div>
      </section>

      {/* Model list */}
      <section className="pt-6">
        {/* Section header */}
        <header className="flex items-center justify-between mb-4">
          <h2 className="font-serif text-[22px] font-medium text-ink leading-tight">
            {copy.collections.inThisCollection}
          </h2>
          <div className="flex items-center gap-1.5">
            <label
              htmlFor="collection-sort"
              className="font-mono text-[12px] text-ink-3"
            >
              {copy.collections.sortLabel}
            </label>
            <select
              id="collection-sort"
              value={sort}
              onChange={(e) => setSort(e.target.value)}
              className="font-mono text-[12px] text-ink bg-paper border border-rule rounded-sm px-2 py-0.5 focus-visible:outline-2 focus-visible:outline-ink"
            >
              {sortOptions.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        </header>

        {sorted.length === 0 ? (
          <EmptyState />
        ) : (
          <div>
            {sorted.map((item) => (
              <CollectionModelRow key={item.slug} item={item} />
            ))}
          </div>
        )}
      </section>

      <DiscussionSection ownerUsername={collection.ownerUsername} collectionSlug={collection.slug} token={token} />
      <ForksSection />
    </>
  )
}

// ---------------------------------------------------------------------------
// Main client export
// ---------------------------------------------------------------------------
export function CollectionDetailClient({
  username,
  slug,
  initialCollection,
  token,
  viewerUsername: _viewerUsername,
}: Props) {
  const {
    data,
    isLoading,
    isError,
    refetch,
  } = useCollection(username, slug, { initialData: initialCollection })

  const collection = (() => {
    if (!data) return null
    const d = data as { data?: Collection } | Collection
    return 'data' in d && d.data ? d.data : (d as Collection)
  })()

  return (
    <>
      <Breadcrumb username={username} slug={slug} />
      <div className="container-page">
        {/* Loading */}
        {isLoading && !collection && (
          <>
            <HeroSkeleton />
            <div className="pt-6">
              <ModelListSkeleton />
            </div>
          </>
        )}

        {/* Error */}
        {isError && !collection && (
          <ErrorState onRetry={refetch} />
        )}

        {/* Loaded */}
        {collection && (
          <CollectionLoaded collection={collection} token={token} />
        )}

        {/* Empty (API returned but no data) */}
        {!isLoading && !isError && !collection && (
          <EmptyState />
        )}
      </div>
    </>
  )
}
