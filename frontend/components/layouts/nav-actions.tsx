'use client'

// NavActions — client component for the interactive auth-aware portion of the nav.
// Receives session data from the server wrapper (Nav) as props; never calls auth() itself.

import Link from 'next/link'
import { signOut } from 'next-auth/react'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { ROUTES } from '@/lib/constants'
import { copy } from '@/lib/copy'

interface NavActionsProps {
  isSignedIn: boolean
  username?: string
  avatarUrl?: string
  displayName?: string
}

// Shared link class helpers matching button variants used in the nav
const navLinkPrimary =
  'inline-flex h-7 items-center justify-center rounded-[min(var(--radius-md),12px)] border border-transparent bg-primary px-2.5 text-[0.8rem] font-medium text-primary-foreground transition-opacity hover:opacity-90'
const navLinkGhost =
  'inline-flex h-7 items-center justify-center rounded-[min(var(--radius-md),12px)] border border-transparent px-2.5 text-[0.8rem] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground'

export function NavActions({ isSignedIn, username, avatarUrl, displayName }: NavActionsProps) {
  if (isSignedIn && username) {
    return (
      <div className="hidden md:flex items-center gap-2">
        <Link href={ROUTES.publish} className={navLinkPrimary}>
          {copy.nav.publish}
        </Link>
        <button
          onClick={() => signOut({ callbackUrl: ROUTES.home })}
          className="flex items-center gap-2 rounded-md px-2 py-1 text-sm text-muted-foreground hover:text-foreground hover:bg-accent transition-colors"
          title={copy.nav.signOut}
        >
          <Avatar className="size-6">
            {avatarUrl && <AvatarImage src={avatarUrl} alt={displayName ?? username} />}
            <AvatarFallback className="text-xs">
              {(displayName ?? username).slice(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <span className="hidden lg:inline">{username}</span>
        </button>
      </div>
    )
  }

  return (
    <div className="hidden md:flex items-center gap-2">
      <Link href={ROUTES.signin} className={navLinkGhost}>
        {copy.nav.signIn}
      </Link>
      <Link href={ROUTES.publish} className={navLinkPrimary}>
        {copy.nav.publish}
      </Link>
    </div>
  )
}
