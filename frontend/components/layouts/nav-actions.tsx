'use client'

// NavActions — client component for the interactive auth-aware portion of the nav.
// Receives session data from the server wrapper (Nav) as props; never calls auth() itself.

import Link from 'next/link'
import { signOut } from 'next-auth/react'
import { Button } from '@/components/ui/button'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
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
      <div className="hidden md:flex items-center gap-2">
        <Button
          size="sm"
          nativeButton={false} nativeButton={false} render={<Link href={ROUTES.publish} />}
        >
          {copy.nav.publish}
        </Button>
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
      <Button
        variant="ghost"
        size="sm"
        nativeButton={false} nativeButton={false} render={<Link href={ROUTES.signin} />}
      >
        {copy.nav.signIn}
      </Button>
      <Button
        size="sm"
        nativeButton={false} nativeButton={false} render={<Link href={ROUTES.publish} />}
      >
        {copy.nav.publish}
      </Button>
    </div>
  )
}
