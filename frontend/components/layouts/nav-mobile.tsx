// use client: needs Sheet open/close state for mobile hamburger menu
'use client'

import Link from 'next/link'
import { MenuIcon } from 'lucide-react'
import { signIn, signOut } from 'next-auth/react'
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

interface NavMobileProps {
  isSignedIn?: boolean
  username?: string
}

export function NavMobile({ isSignedIn, username }: NavMobileProps) {
  return (
    <Sheet>
      <SheetTrigger
        render={
          <Button
            variant="ghost"
            size="icon"
            className="md:hidden text-muted-foreground hover:text-foreground"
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
            className="rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
          >
            {copy.landing.ctaBrowse}
          </Link>
          <Link
            href={ROUTES.publish}
            className="rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
          >
            {copy.nav.publish}
          </Link>
          {isSignedIn && username ? (
            <button
              onClick={() => signOut({ callbackUrl: ROUTES.home })}
              className="rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground transition-colors text-left"
            >
              {copy.nav.signOut} ({username})
            </button>
          ) : (
            <button
              onClick={() => signIn('github')}
              className="rounded-md px-3 py-2 text-sm text-muted-foreground hover:bg-accent hover:text-foreground transition-colors text-left"
            >
              {copy.nav.signIn}
            </button>
          )}
        </nav>
      </SheetContent>
    </Sheet>
  )
}
