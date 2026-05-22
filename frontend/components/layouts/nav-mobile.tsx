// use client: needs Sheet open/close state for mobile hamburger menu
'use client'

import { SheetNavMobile } from '@/components/sheets/nav/mobile'

interface NavMobileProps {
  isSignedIn?: boolean
  username?: string
}

export function NavMobile({ isSignedIn, username }: NavMobileProps) {
  return <SheetNavMobile isSignedIn={isSignedIn} username={username} />
}
