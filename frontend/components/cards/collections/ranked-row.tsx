import Link from 'next/link'
import { Skeleton } from '@/components/ui/skeleton'
import { MiniMosaic } from '@/components/cards/collections/cover'
import { copy } from '@/lib/copy'
import { ROUTES } from '@/lib/constants'
import type { CollectionSummary } from '@/lib/sdk'

interface RankedCollectionRowProps {
  collection: CollectionSummary
  rank: number
}

export function RankedCollectionRow({ collection, rank }: RankedCollectionRowProps) {
  const href = ROUTES.collectionDetail(collection.ownerUsername, collection.slug)
  const rankStr = String(rank).padStart(2, '0')

  return (
    <div className="flex items-center gap-5 py-4 border-b border-rule group hover:bg-paper-2 transition-colors -mx-2 px-2">
      {/* Rank */}
      <span className="font-mono text-[22px] tabular-nums text-ink-4 w-8 shrink-0 text-right">
        {rankStr}
      </span>

      <MiniMosaic thumbnails={collection.thumbnailUrls} />

      {/* Info */}
      <div className="flex-1 min-w-0">
        <Link href={href} className="no-underline">
          <p className="font-serif text-[18px] font-medium text-ink leading-tight hover:text-ink-2 transition-colors line-clamp-1">
            {collection.name}
          </p>
        </Link>
        <p className="font-mono text-[11px] text-ink-3 mt-0.5">
          @{collection.ownerUsername}
        </p>
      </div>

      {/* Pin count */}
      {collection.pinCount > 0 && (
        <span className="font-mono text-[13px] text-ink-3 shrink-0">
          {copy.collections.pins(collection.pinCount)}
        </span>
      )}
    </div>
  )
}

export function RankedCollectionRowSkeleton({ rank }: { rank: number }) {
  return (
    <div className="flex items-center gap-5 py-4 border-b border-rule -mx-2 px-2">
      <span className="font-mono text-[22px] text-ink-4 w-8 text-right">
        {String(rank).padStart(2, '0')}
      </span>
      <Skeleton className="size-14 rounded shrink-0" />
      <div className="flex-1 space-y-1.5">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-3 w-20" />
      </div>
    </div>
  )
}
