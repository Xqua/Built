// use client: needs onClick handler and useMutation
"use client"

import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { usePinModel } from '@/lib/queries/models'
import { copy } from '@/lib/copy'
import { ROUTES } from '@/lib/constants'

// Simple pin SVG icon — no external icon dependency
function PinIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      fill="currentColor"
      aria-hidden="true"
      className={className}
    >
      <path d="M9.5 1.5a.5.5 0 0 1 .854-.354l4 4A.5.5 0 0 1 13.5 6.5l-1.793 1.793-.354.354.354.354 1.793 1.793a.5.5 0 0 1-.707.707L11 9.707l-.354-.354-.354.354L8.5 11.5V14a.5.5 0 0 1-.854.354l-3-3A.5.5 0 0 1 4.5 11h2.5L4.293 8.293 2.5 10H2a.5.5 0 0 1-.354-.854l7-7A.5.5 0 0 1 9 2.5V1.5z" />
    </svg>
  )
}

interface Props {
  authorUsername: string
  modelSlug: string
  pinCount: number
  pinned?: boolean
  token: string | undefined
}

export function ButtonModelPin({ authorUsername, modelSlug, pinCount, pinned = false, token }: Props) {
  const { mutate: pin, isPending } = usePinModel()

  if (!token) {
    return (
      <Button variant="outline" size="sm" nativeButton={false} render={<Link href={ROUTES.signin} />}>
        <PinIcon className="size-3.5" />
        {pinCount > 0 && <span>{pinCount}</span>}
        <span>{copy.models.pinButton}</span>
      </Button>
    )
  }

  return (
    <Button
      variant={pinned ? 'default' : 'outline'}
      size="sm"
      disabled={isPending}
      aria-label={copy.models.pinAriaLabel}
      aria-pressed={pinned}
      onClick={() => {
        if (isPending) return
        pin({ authorUsername, modelSlug, token, currentlyPinned: pinned })
      }}
    >
      <PinIcon className="size-3.5" />
      {pinCount > 0 && <span>{pinCount}</span>}
      <span>{copy.models.pinButton}</span>
    </Button>
  )
}
