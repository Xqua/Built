// use client: Sheet open/close state for mobile hamburger menu
'use client'

import Link from 'next/link'
import { MenuIcon } from 'lucide-react'
import { signOut } from 'next-auth/react'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { ROUTES } from '@/lib/constants'
import { copy } from '@/lib/copy'

interface SheetNavMobileProps {
  isSignedIn?: boolean
  username?: string
}

export function SheetNavMobile({ isSignedIn, username }: SheetNavMobileProps) {
  return (
    <Sheet>
      <SheetTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden text-ink-2 hover:text-ink"
            aria-label={copy.nav.openMenu}
          />
        }
      >
        <MenuIcon className="size-5" />
      </SheetTrigger>
      <SheetContent side="left" className="w-64">
        <SheetHeader>
          <SheetTitle className="text-lg font-semibold tracking-tight">
            Built
          </SheetTitle>
        </SheetHeader>
        <nav className="flex flex-col gap-1 px-4 py-4">
          <Link
            href={ROUTES.search}
            className="rounded px-3 py-2 text-sm text-ink-2 hover:bg-paper-2 hover:text-ink transition-colors"
          >
            {copy.landing.ctaBrowse}
          </Link>
          <Link
            href={ROUTES.timeline}
            className="rounded px-3 py-2 text-sm text-ink-2 hover:bg-paper-2 hover:text-ink transition-colors"
          >
            {copy.timeline.title}
          </Link>
          <Link
            href={ROUTES.collections}
            className="rounded px-3 py-2 text-sm text-ink-2 hover:bg-paper-2 hover:text-ink transition-colors"
          >
            {copy.collections.browseTitle}
          </Link>
          <Link
            href={ROUTES.builds}
            className="rounded px-3 py-2 text-sm text-ink-2 hover:bg-paper-2 hover:text-ink transition-colors"
          >
            {copy.tabs.builds}
          </Link>
          <Link
            href={ROUTES.publish}
            className="rounded px-3 py-2 text-sm text-ink-2 hover:bg-paper-2 hover:text-ink transition-colors"
          >
            {copy.nav.publish}
          </Link>
          {isSignedIn && username ? (
            <button
              onClick={() => signOut({ callbackUrl: ROUTES.home })}
              className="rounded px-3 py-2 text-sm text-ink-2 hover:bg-paper-2 hover:text-ink transition-colors text-left"
            >
              {copy.nav.signOut} ({username})
            </button>
          ) : (
            <Link
              href={ROUTES.signin}
              className="rounded px-3 py-2 text-sm text-ink-2 hover:bg-paper-2 hover:text-ink transition-colors"
            >
              {copy.nav.signIn}
            </Link>
          )}
        </nav>
      </SheetContent>
    </Sheet>
  )
}
