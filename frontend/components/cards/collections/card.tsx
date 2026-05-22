import Link from 'next/link'
import { Skeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import { CoverMosaic } from '@/components/cards/collections/cover'
import { copy } from '@/lib/copy'
import { ROUTES } from '@/lib/constants'
import type { CollectionSummary } from '@/lib/sdk'

// ---------------------------------------------------------------------------
// Collection grid card
// ---------------------------------------------------------------------------
interface CollectionCardProps {
  collection: CollectionSummary
  editorsPick?: boolean
}

export function CollectionCard({ collection, editorsPick }: CollectionCardProps) {
  const href = ROUTES.collectionDetail(collection.ownerUsername, collection.slug)

  return (
    <Link
      href={href}
      className="flex flex-col overflow-hidden rounded border border-rule bg-paper no-underline hover:border-ink-2 transition-colors"
    >
      <CoverMosaic
        thumbnails={collection.thumbnailUrls.map((u) => u || null)}
        className="border-b border-rule"
      />

      {/* Body */}
      <div className="p-4 flex flex-col gap-2 flex-1">
        {editorsPick && (
          <Badge size="sm" variant="oxide">{copy.collections.editorsPick}</Badge>
        )}
        <h3 className="font-serif text-[20px] font-medium text-ink leading-snug line-clamp-2 mt-1">
          {collection.name}
        </h3>
        <p className="font-mono text-[11px] text-ink-3">@{collection.ownerUsername}</p>
        {collection.description && (
          <p className="font-serif text-[13px] text-ink-2 italic leading-snug line-clamp-2">
            &ldquo;{collection.description}&rdquo;
          </p>
        )}
        <p className="font-mono text-[11px] text-ink-3 mt-auto pt-2">
          {copy.collections.models(collection.modelCount)}
          {collection.pinCount > 0 && (
            <> · {copy.collections.pins(collection.pinCount)}</>
          )}
        </p>
      </div>
    </Link>
  )
}

export function CollectionCardSkeleton() {
  return (
    <div className="flex flex-col overflow-hidden rounded border border-rule bg-paper">
      <div className="border-b border-rule">
        <div className="grid grid-cols-2 gap-px bg-rule">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="aspect-square bg-paper-2 animate-pulse" />
          ))}
        </div>
      </div>
      <div className="p-4 space-y-2">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-3/4" />
      </div>
    </div>
  )
}
