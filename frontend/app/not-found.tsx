import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { ROUTES } from '@/lib/constants'

export default function NotFound() {
  return (
    <div className="flex flex-col flex-1 items-center justify-center min-h-[60vh] px-4 text-center">
      <p className="text-xs font-mono text-muted-foreground uppercase tracking-widest mb-3">
        404
      </p>
      <h1 className="text-2xl font-semibold text-foreground mb-2">
        Model not found
      </h1>
      <p className="text-sm text-muted-foreground mb-6 max-w-sm">
        This page doesn&apos;t exist, or the model may have been removed.
      </p>
      <Button nativeButton={false} render={<Link href={ROUTES.home} />}>
        Back to home
      </Button>
    </div>
  )
}
