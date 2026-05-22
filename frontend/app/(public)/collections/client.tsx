// uses useState for tab/sort/filter, TanStack Query for collections data
"use client"

import { useState } from 'react'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Eyebrow } from '@/components/ui/eyebrow'
import { CollectionCard, CollectionCardSkeleton } from '@/components/cards/collections/card'
import { RankedCollectionRow, RankedCollectionRowSkeleton } from '@/components/cards/collections/ranked-row'
import { YoursRow, YoursRowSkeleton } from '@/components/cards/collections/yours-row'
import { useBrowseCollections, useActorCollections, extractCollectionList } from '@/lib/queries/collections'
import { copy } from '@/lib/copy'
import { ROUTES } from '@/lib/constants'
import type { CollectionBrowseResult, CollectionSummary } from '@/lib/sdk'

type Tab = 'discover' | 'most-pinned' | 'yours'
type Sort = 'recent' | 'most-pinned' | 'most-models'

interface Props {
  initialItems: unknown
  token: string | undefined | null
  viewerUsername: string | undefined
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function extractBrowseItems(data: unknown): CollectionSummary[] {
  if (!data) return []
  const d = data as { data?: CollectionBrowseResult } | CollectionBrowseResult
  const payload = 'data' in (d as object) ? (d as { data: CollectionBrowseResult }).data : d as CollectionBrowseResult
  return payload?.items ?? []
}

function sortItems(items: CollectionSummary[], sort: Sort): CollectionSummary[] {
  const copy = [...items]
  if (sort === 'most-pinned') return copy.sort((a, b) => b.pinCount - a.pinCount)
  if (sort === 'most-models') return copy.sort((a, b) => b.modelCount - a.modelCount)
  return copy // 'recent' — already sorted by created_at desc from API
}

// ---------------------------------------------------------------------------
// Section header
// ---------------------------------------------------------------------------
function SectionHeader({ title, action }: { title: string; action?: React.ReactNode }) {
  return (
    <div className="flex items-baseline justify-between pb-3 border-b border-rule mb-5">
      <h2 className="text-sub">{title}</h2>
      {action}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Error state
// ---------------------------------------------------------------------------
function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="py-16 text-center space-y-3">
      <p className="font-mono text-sm text-ink-3">{copy.collections.errorMessage}</p>
      <Button variant="secondary" size="sm" onClick={onRetry}>{copy.common.tryAgain}</Button>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Discover tab
// ---------------------------------------------------------------------------
function DiscoverTab({
  items,
  isLoading,
  isError,
  refetch,
  sort,
}: {
  items: CollectionSummary[]
  isLoading: boolean
  isError: boolean
  refetch: () => void
  sort: Sort
}) {
  const sorted = sortItems(items, sort)

  if (isLoading && items.length === 0) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {[0, 1, 2, 3, 4, 5].map((i) => <CollectionCardSkeleton key={i} />)}
      </div>
    )
  }

  if (isError) return <ErrorState onRetry={refetch} />

  if (sorted.length === 0) {
    return (
      <div className="py-16 text-center border border-rule rounded bg-paper-2">
        <p className="font-serif text-[22px] font-medium text-ink mb-2">{copy.collections.browseEmpty}</p>
        <p className="font-mono text-sm text-ink-3 mb-6">Publish a model and curate your first set.</p>
        <Button variant="default" size="sm" nativeButton={false} render={<Link href={ROUTES.publish} />}>
          {copy.nav.publish}
        </Button>
      </div>
    )
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
      {sorted.map((col) => (
        <CollectionCard key={`${col.ownerUsername}/${col.slug}`} collection={col} />
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Most pinned tab
// ---------------------------------------------------------------------------
function MostPinnedTab({
  items,
  isLoading,
  isError,
  refetch,
}: {
  items: CollectionSummary[]
  isLoading: boolean
  isError: boolean
  refetch: () => void
}) {
  const ranked = [...items].sort((a, b) => b.pinCount - a.pinCount)

  if (isLoading && items.length === 0) {
    return (
      <div>
        {[1, 2, 3, 4, 5, 6, 7, 8].map((i) => (
          <RankedCollectionRowSkeleton key={i} rank={i} />
        ))}
      </div>
    )
  }

  if (isError) return <ErrorState onRetry={refetch} />

  if (ranked.length === 0) {
    return <p className="font-mono text-sm text-ink-3 py-8">{copy.collections.browseEmpty}</p>
  }

  return (
    <div>
      {ranked.map((col, i) => (
        <RankedCollectionRow key={`${col.ownerUsername}/${col.slug}`} collection={col} rank={i + 1} />
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Yours tab
// ---------------------------------------------------------------------------
function YoursTab({
  viewerUsername,
  token,
}: {
  viewerUsername: string | undefined
  token: string | undefined | null
}) {
  const { data, isLoading, isError, refetch } = useActorCollections(viewerUsername ?? '')
  const collections = extractCollectionList(data)

  if (!viewerUsername || !token) {
    return (
      <div className="py-16 text-center border border-rule rounded bg-paper-2 space-y-3">
        <p className="font-serif text-[22px] font-medium text-ink">{copy.collections.yourEmptyTitle}</p>
        <p className="font-mono text-sm text-ink-3">{copy.collections.yourEmptyBody}</p>
        <Button variant="default" size="sm" nativeButton={false} render={<Link href={ROUTES.signin} />}>
          {copy.nav.signIn}
        </Button>
      </div>
    )
  }

  if (isLoading && collections.length === 0) {
    return (
      <div>
        {[0, 1, 2].map((i) => <YoursRowSkeleton key={i} />)}
      </div>
    )
  }

  if (isError) return <ErrorState onRetry={refetch} />

  if (collections.length === 0) {
    return (
      <div className="py-16 text-center border border-rule rounded bg-paper-2 space-y-3">
        <p className="font-serif text-[22px] font-medium text-ink">{copy.collections.yourEmptyTitle}</p>
        <p className="font-mono text-sm text-ink-3">{copy.collections.yourEmptyBody}</p>
        <Button variant="default" size="sm" nativeButton={false} render={<Link href={ROUTES.collectionsNew} />}>
          {copy.collections.newCollection}
        </Button>
      </div>
    )
  }

  return (
    <div>
      {collections.map((col) => (
        <YoursRow key={col.slug} collection={col} />
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main client
// ---------------------------------------------------------------------------
export function CollectionsBrowseClient({ initialItems, token, viewerUsername }: Props) {
  const [tab, setTab] = useState<Tab>('discover')
  const [sort, setSort] = useState<Sort>('recent')

  const {
    data,
    isLoading,
    isError,
    refetch,
  } = useBrowseCollections(undefined, 40)

  const items = data ? extractBrowseItems(data) : extractBrowseItems(initialItems)

  const tabClass = (active: boolean) =>
    `h-8 px-3.5 rounded border text-sm font-sans transition-colors ${
      active
        ? 'bg-ink text-paper border-ink'
        : 'bg-paper text-ink-2 border-rule hover:border-ink hover:text-ink'
    }`

  return (
    <div className="container-page py-10">
      {/* Masthead */}
      <div className="flex items-start justify-between mb-7">
        <div>
          <Eyebrow className="block mb-2">{copy.collections.browseEyebrow}</Eyebrow>
          <h1 className="text-hero">{copy.collections.browseTitle}.</h1>
          <p className="font-sans text-[17px] text-ink-2 max-w-md mt-3">
            {copy.collections.browseSubtitle}
          </p>
        </div>
        <div className="flex gap-2 mt-1 shrink-0">
          {token && viewerUsername && (
            <Button
              variant="default"
              size="sm"
              nativeButton={false}
              render={<Link href={ROUTES.collectionsNew} />}
            >
              {copy.collections.newCollection}
            </Button>
          )}
          {token && viewerUsername && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setTab('yours')}
            >
              {copy.collections.myCollections}
            </Button>
          )}
        </div>
      </div>

      {/* Tab bar + sort */}
      <div className="flex items-center gap-2 pb-5 border-b border-rule mb-7">
        <div className="flex gap-1.5">
          <button className={tabClass(tab === 'discover')} onClick={() => setTab('discover')}>
            {copy.collections.tabDiscover}
          </button>
          <button className={tabClass(tab === 'most-pinned')} onClick={() => setTab('most-pinned')}>
            {copy.collections.tabMostPinned}
          </button>
          {(token && viewerUsername) && (
            <button className={tabClass(tab === 'yours')} onClick={() => setTab('yours')}>
              {copy.collections.tabYours}
            </button>
          )}
        </div>

        {tab !== 'yours' && (
          <div className="flex items-center gap-1.5 ml-auto">
            <label htmlFor="col-sort" className="font-mono text-[12px] text-ink-3">
              {copy.collections.browseSortLabel}
            </label>
            <select
              id="col-sort"
              value={sort}
              onChange={(e) => setSort(e.target.value as Sort)}
              className="font-mono text-[12px] text-ink bg-paper border border-rule rounded-sm px-2 py-0.5 focus-visible:outline-2 focus-visible:outline-ink"
            >
              <option value="recent">{copy.collections.sortRecent}</option>
              <option value="most-pinned">{copy.collections.sortMostPinned}</option>
              <option value="most-models">{copy.collections.sortMostModels}</option>
            </select>
          </div>
        )}
      </div>

      {/* Tab content */}
      {tab === 'discover' && (
        <section>
          <SectionHeader title={copy.collections.tabDiscover} />
          <DiscoverTab
            items={items}
            isLoading={isLoading}
            isError={isError}
            refetch={refetch}
            sort={sort}
          />
        </section>
      )}

      {tab === 'most-pinned' && (
        <section>
          <SectionHeader title={copy.collections.tabMostPinned} />
          <MostPinnedTab
            items={items}
            isLoading={isLoading}
            isError={isError}
            refetch={refetch}
          />
        </section>
      )}

      {tab === 'yours' && (
        <section id="yours">
          <SectionHeader
            title={copy.collections.tabYours}
            action={
              token && viewerUsername ? (
                <Button
                  variant="outline"
                  size="sm"
                  nativeButton={false}
                  render={<Link href={ROUTES.collectionsNew} />}
                >
                  {copy.collections.newCollection}
                </Button>
              ) : undefined
            }
          />
          <YoursTab viewerUsername={viewerUsername} token={token} />
        </section>
      )}
    </div>
  )
}
