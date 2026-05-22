// use client: onClick event handler for signOut
'use client'

// NavActions — client component for the interactive auth-aware portion of the nav.
// Receives session data from the server wrapper (Nav) as props; never calls auth() itself.

import Link from 'next/link'
import { signOut } from 'next-auth/react'
import { Avatar, AvatarImage } from '@/components/ui/avatar'
import { cn } from '@/lib/utils'
import { buttonVariants } from '@/components/ui/button'
import { ROUTES } from '@/lib/constants'
import { copy } from '@/lib/copy'

interface NavActionsProps {
  isSignedIn: boolean
  username?: string
  avatarUrl?: string
  displayName?: string
}

export function NavActions({ isSignedIn, username, avatarUrl, displayName }: NavActionsProps) {
  if (isSignedIn && username) {
    return (
      <div className="hidden md:flex items-center gap-2.5">
        <Link href={ROUTES.publish} className={cn(buttonVariants({ variant: 'ghost', size: 'sm' }))}>
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4">
            <path d="M12 5v14M5 12h14" />
          </svg>
          {copy.nav.publish}
        </Link>
        <button
          onClick={() => signOut({ callbackUrl: ROUTES.home })}
          className="flex items-center gap-2 rounded px-2 py-1 text-sm text-ink-2 hover:text-ink hover:bg-paper-2 transition-colors"
          title={copy.nav.signOut}
        >
          <Avatar size="sm" className="size-[30px] text-[12px]">
            {avatarUrl && <AvatarImage src={avatarUrl} alt={displayName ?? username} />}
            {(displayName ?? username).slice(0, 1).toUpperCase()}
          </Avatar>
          <span className="hidden lg:inline font-mono text-xs">{username}</span>
        </button>
      </div>
    )
  }

  return (
    <div className="hidden md:flex items-center gap-2">
      <Link href={ROUTES.signin} className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}>
        {copy.nav.signIn}
      </Link>
      <Link href={ROUTES.publish} className={cn(buttonVariants({ size: 'sm' }))}>
        {copy.nav.publish}
      </Link>
    </div>
  )
}
