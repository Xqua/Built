// Nav — server component.
// Reads the NextAuth session server-side and passes auth state to NavActions (client).
// Search form and logo are static; no client JS needed for them.

import Link from 'next/link'
import { SearchIcon } from 'lucide-react'
import { NavMobile } from '@/components/layouts/nav-mobile'
import { NavActions } from '@/components/layouts/nav-actions'
import { ROUTES } from '@/lib/constants'
import { copy } from '@/lib/copy'
import { auth } from '@/auth'

export async function Nav() {
  const session = await auth()
  // session.builtUsername is declared in types/next-auth.d.ts
  const isSignedIn = !!session?.user
  const username = session?.builtUsername ?? session?.user?.name ?? undefined
  const avatarUrl = session?.user?.image ?? undefined
  const displayName = session?.user?.name ?? undefined

  return (
    <header className="sticky top-0 z-40 h-16 border-b border-border bg-background/95 backdrop-blur supports-backdrop-filter:bg-background/80">
      <div className="mx-auto flex h-full max-w-7xl items-center gap-4 px-4 sm:px-6 lg:px-8">
        {/* Logo */}
        <Link
          href={ROUTES.home}
          className="shrink-0 text-base font-semibold tracking-tight text-foreground hover:text-primary transition-colors"
        >
          Built
        </Link>

        {/* Search */}
        <form
          method="get"
          action={ROUTES.search}
          className="hidden md:flex flex-1 max-w-md"
        >
          <div className="relative w-full">
            <SearchIcon className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground pointer-events-none" />
            <input
              type="search"
              name="q"
              placeholder={copy.nav.searchPlaceholder}
              className="w-full rounded-md border border-border bg-secondary pl-9 pr-3 py-1.5 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:border-transparent transition-colors"
            />
          </div>
        </form>

        {/* Spacer */}
        <div className="flex-1 md:hidden" />

        {/* Desktop actions — auth-aware client component */}
        <NavActions
          isSignedIn={isSignedIn}
          username={username}
          avatarUrl={avatarUrl}
          displayName={displayName}
        />

        {/* Mobile hamburger */}
        <NavMobile isSignedIn={isSignedIn} username={username} />
      </div>
    </header>
  )
}
