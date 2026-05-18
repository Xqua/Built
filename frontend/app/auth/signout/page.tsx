// Sign-out page — server component that triggers NextAuth sign-out via a form action.
// We use a form with a server action rather than a client-side signOut() call
// so it works without JavaScript and follows the Next.js App Router pattern.

import { signOut } from '@/auth'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import { ROUTES } from '@/lib/constants'

export default function SignOutPage() {
  return (
    <div className="flex flex-col flex-1 items-center justify-center min-h-[60vh] px-4 text-center">
      <h1 className="text-2xl font-semibold text-foreground mb-2">
        Sign out of Built?
      </h1>
      <p className="text-sm text-muted-foreground mb-8 max-w-sm">
        You can sign back in at any time with GitHub.
      </p>

      <div className="flex flex-col gap-3 w-full max-w-xs">
        <form
          action={async () => {
            'use server'
            await signOut({ redirectTo: ROUTES.home })
          }}
        >
          <Button type="submit" className="w-full" variant="destructive">
            Sign out
          </Button>
        </form>

        <Button variant="ghost" nativeButton={false} nativeButton={false} render={<Link href={ROUTES.home} />}>
          Cancel
        </Button>
      </div>
    </div>
  )
}
