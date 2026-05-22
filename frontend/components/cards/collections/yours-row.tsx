import Link from 'next/link'
import { Skeleton } from '@/components/ui/skeleton'
import { Badge } from '@/components/ui/badge'
import { MiniMosaic } from '@/components/cards/collections/cover'
import { ROUTES } from '@/lib/constants'
import type { Collection } from '@/lib/sdk'

interface YoursRowProps {
  collection: Collection
}

export function YoursRow({ collection }: YoursRowProps) {
  const href = ROUTES.collectionDetail(collection.ownerUsername, collection.slug)

  return (
    <div className="flex items-center gap-4 py-4 border-b border-rule hover:bg-paper-2 transition-colors -mx-2 px-2">
      <MiniMosaic thumbnails={collection.thumbnailUrls} />

      {/* Info */}
      <div className="flex-1 min-w-0">
        <Link href={href} className="no-underline">
          <p className="font-serif text-[17px] font-medium text-ink leading-tight hover:text-ink-2 transition-colors line-clamp-1">
            {collection.name}
          </p>
        </Link>
        <p className="font-mono text-[11px] text-ink-3 mt-0.5">
          {collection.modelCount} {collection.modelCount === 1 ? 'model' : 'models'}
        </p>
      </div>

      {/* Draft badge placeholder — future: collection.status */}
      <div className="shrink-0">
        <Badge size="sm" variant="outline">→</Badge>
      </div>
    </div>
  )
}

export function YoursRowSkeleton() {
  return (
    <div className="flex items-center gap-4 py-4 border-b border-rule -mx-2 px-2">
      <Skeleton className="size-14 rounded shrink-0" />
      <div className="flex-1 space-y-1.5">
        <Skeleton className="h-4 w-48" />
        <Skeleton className="h-3 w-20" />
      </div>
    </div>
  )
}
