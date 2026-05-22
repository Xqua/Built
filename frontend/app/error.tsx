// use client: Next.js error boundary requires client component
'use client'

import { useEffect } from 'react'
import { Button } from '@/components/ui/button'

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    // Log to error reporting in production
    console.error(error)
  }, [error])

  return (
    <div className="flex flex-col flex-1 items-center justify-center min-h-[60vh] px-4 text-center">
      <h1 className="text-2xl font-semibold text-ink mb-2">
        Something went wrong
      </h1>
      <p className="text-sm text-ink-3 mb-6 max-w-sm">
        {error.message ?? 'An unexpected error occurred. Please try again.'}
      </p>
      <Button onClick={reset}>Try again</Button>
    </div>
  )
}
