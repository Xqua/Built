import Image from 'next/image'
import Link from 'next/link'
import { Badge } from '@/components/ui/badge'
import { Eyebrow } from '@/components/ui/eyebrow'
import { Skeleton } from '@/components/ui/skeleton'
import { copy } from '@/lib/copy'
import { ROUTES } from '@/lib/constants'
import type { CollectionModelItem } from '@/lib/sdk'

interface CollectionModelRowProps {
  item: CollectionModelItem
}

export function CollectionModelRow({ item }: CollectionModelRowProps) {
  const href = ROUTES.modelDetail(item.actorUsername, item.slug)

  return (
    <article className="flex gap-4 py-5 border-b border-rule last:border-b-0">
      {/* Thumbnail */}
      <Link
        href={href}
        className="shrink-0 size-20 rounded border border-rule bg-paper-2 overflow-hidden relative block"
        tabIndex={-1}
        aria-hidden="true"
      >
        {item.thumbnailUrl ? (
          <Image
            src={item.thumbnailUrl}
            alt={item.name}
            fill
            unoptimized
            className="object-cover"
            sizes="80px"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-b from-paper to-paper-2" />
        )}
      </Link>

      {/* Content */}
      <div className="flex-1 min-w-0 flex flex-col gap-1">
        {/* Author + position */}
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10.5px] uppercase tracking-[0.04em] text-ink-3">
            {item.position}
          </span>
          <span className="font-mono text-[11px] text-ink-2">
            @{item.actorUsername}
          </span>
        </div>

        {/* Title */}
        <Link href={href} className="no-underline">
          <h3 className="font-serif text-[18px] font-medium leading-snug text-ink hover:text-ink-2 transition-colors">
            {item.name}
          </h3>
        </Link>

        {/* Curator note */}
        {item.curatorNote && (
          <p className="font-sans text-[13.5px] text-ink-4 leading-snug">
            <span className="italic">&ldquo;{item.curatorNote}&rdquo;</span>
            {' '}
            <span className="font-mono text-[11px] text-ink-3 not-italic">
              — {copy.collections.curatorNote}
            </span>
          </p>
        )}

        {/* Tags */}
        {item.tags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {item.tags.map((tag) => (
              <span key={tag} className="font-mono text-[11px] text-ink-2">
                #{tag}
              </span>
            ))}
          </div>
        )}

        {/* Footer row */}
        <div className="flex items-center justify-between mt-auto pt-1">
          <div className="flex items-center gap-3 font-mono text-[12px] tabular-nums text-ink-3">
            {item.buildCount > 0 && (
              <span>{item.buildCount} {copy.models.buildCount(item.buildCount).split(' ').slice(1).join(' ')}</span>
            )}
            {item.pinCount > 0 && (
              <span>{item.pinCount} pinned</span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {item.license && (
              <Badge size="sm" variant="oxide">{item.license}</Badge>
            )}
            <Link
              href={href}
              className="font-sans text-[13px] font-medium text-ink border border-rule rounded-sm px-2.5 py-1 hover:bg-paper-2 transition-colors"
            >
              {copy.collections.openModel}
            </Link>
          </div>
        </div>
      </div>
    </article>
  )
}

export function CollectionModelRowSkeleton() {
  return (
    <div className="flex gap-4 py-5 border-b border-rule">
      <Skeleton className="shrink-0 size-20 rounded" />
      <div className="flex-1 space-y-2">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-5 w-56" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-3/4" />
        <div className="flex gap-1.5 pt-1">
          <Skeleton className="h-3 w-16" />
          <Skeleton className="h-3 w-16" />
        </div>
      </div>
    </div>
  )
}

export { type CollectionModelItem }
