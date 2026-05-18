import { Skeleton } from '@/components/ui/skeleton'
import { CardModelSummarySkeleton } from '@/components/cards/models/summary'

export default function SearchLoading() {
  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      {/* Search input skeleton */}
      <div className="max-w-xl">
        <Skeleton className="h-10 w-full rounded-md" />
      </div>

      {/* Filter row */}
      <div className="flex gap-2">
        <Skeleton className="h-8 w-24 rounded-md" />
        <Skeleton className="h-8 w-24 rounded-md" />
      </div>

      {/* Results grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <CardModelSummarySkeleton key={i} />
        ))}
      </div>
    </div>
  )
}
