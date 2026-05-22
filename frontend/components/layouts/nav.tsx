// Nav — server component.
// Reads the NextAuth session server-side and passes auth state to NavActions (client).

import { NavMobile } from '@/components/layouts/nav-mobile'
import { NavActions } from '@/components/layouts/nav-actions'
import { BuiltMark } from '@/components/layouts/built-mark'
import { SearchInput } from '@/components/ui/search-input'
import { InstanceBar } from '@/components/layouts/instance-bar'
import { ROUTES } from '@/lib/constants'
import { copy } from '@/lib/copy'
import { auth } from '@/auth'

const NAV_LINKS = [
  { id: 'browse',      label: 'Browse',      href: ROUTES.search },
  { id: 'timeline',    label: 'Timeline',    href: ROUTES.timeline },
  { id: 'collections', label: 'Collections', href: ROUTES.collections },
  { id: 'builds',      label: 'Builds',      href: ROUTES.builds },
]

export async function Nav() {
  const session = await auth()
  const isSignedIn = !!session?.user
  const actorHandle = session?.builtUsername ?? session?.user?.name ?? undefined
  const actorAvatarUrl = session?.user?.image ?? undefined
  const actorDisplayName = session?.user?.name ?? undefined

  return (
    <>
      <InstanceBar />
      <header className="sticky top-0 z-40 border-b border-rule bg-paper/95 backdrop-blur supports-backdrop-filter:bg-paper/80">
        <div className="mx-auto flex h-[62px] max-w-[1280px] items-center gap-7 px-8">
          {/* Wordmark */}
          <BuiltMark asLink size="sm" />

          {/* Primary nav */}
          <nav className="hidden md:flex gap-[22px] text-sm">
            {NAV_LINKS.map((link) => (
              <a
                key={link.id}
                href={link.href}
                className="text-ink-2 hover:text-ink no-underline transition-colors"
              >
                {link.label}
              </a>
            ))}
          </nav>

          {/* Search */}
          <form
            method="get"
            action={ROUTES.search}
            className="hidden md:flex flex-1 max-w-[460px] ml-auto"
          >
            <SearchInput
              name="q"
              placeholder={copy.nav.searchPlaceholder}
              className="w-full"
            />
          </form>

          {/* Desktop actions */}
          <NavActions
            isSignedIn={isSignedIn}
            username={actorHandle}
            avatarUrl={actorAvatarUrl}
            displayName={actorDisplayName}
          />

          {/* Mobile hamburger */}
          <NavMobile isSignedIn={isSignedIn} username={actorHandle} />
        </div>
      </header>
    </>
  )
}
