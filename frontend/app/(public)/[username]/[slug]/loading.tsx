import { Skeleton } from '@/components/ui/skeleton'

export default function ModelDetailLoading() {
  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
      {/* Author header */}
      <div className="flex items-center gap-3">
        <Skeleton className="size-10 rounded-full shrink-0" />
        <div className="space-y-1">
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-3 w-24" />
        </div>
      </div>

      {/* Separator */}
      <Skeleton className="h-px w-full" />

      {/* 3D viewer hero — 16/9 aspect ratio */}
      <Skeleton className="w-full rounded-xl" style={{ aspectRatio: '16/9' }} />

      {/* Title */}
      <Skeleton className="h-7 w-2/3" />

      {/* Author line */}
      <Skeleton className="h-4 w-32" />

      {/* Description */}
      <div className="space-y-2">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-4/5" />
      </div>

      {/* Separator */}
      <Skeleton className="h-px w-full" />

      {/* Actions row */}
      <div className="flex items-center gap-4">
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-8 w-28 rounded-lg" />
      </div>
    </div>
  )
}
