import { Skeleton } from '@/components/ui/skeleton'
import { CardModelSummarySkeleton } from '@/components/cards/models/summary'

export default function ActorProfileLoading() {
  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
      {/* Profile header */}
      <div className="flex items-start gap-4">
        {/* Avatar skeleton — circle */}
        <Skeleton className="size-16 rounded-full shrink-0" />

        <div className="flex-1 min-w-0 space-y-2">
          {/* Display name */}
          <Skeleton className="h-6 w-40" />
          {/* @username */}
          <Skeleton className="h-4 w-24" />
          {/* Bio */}
          <Skeleton className="h-4 w-full mt-2" />
          <Skeleton className="h-4 w-3/4" />
          {/* Followers / following */}
          <div className="flex gap-4 mt-2">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-3 w-20" />
          </div>
        </div>

        {/* Follow button */}
        <Skeleton className="h-8 w-20 rounded-lg" />
      </div>

      {/* Separator */}
      <Skeleton className="h-px w-full" />

      {/* Tab bar */}
      <div className="flex gap-2 border-b border-border pb-2">
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-4 w-16" />
        <Skeleton className="h-4 w-16" />
      </div>

      {/* Model grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <CardModelSummarySkeleton key={i} />
        ))}
      </div>
    </div>
  )
}
