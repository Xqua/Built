'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { Suspense } from 'react'
import { Button } from '@/components/ui/button'

const ERROR_MESSAGES: Record<string, string> = {
  Configuration: 'There is a problem with the server configuration.',
  AccessDenied: 'You do not have permission to sign in.',
  Verification: 'The verification link has expired or has already been used.',
  OAuthSignin: 'Could not start the OAuth sign-in flow.',
  OAuthCallback: 'Could not complete the OAuth sign-in flow.',
  OAuthCreateAccount: 'Could not create an account for this OAuth profile.',
  Default: 'An unexpected authentication error occurred.',
}

function ErrorContent() {
  const params = useSearchParams()
  const error = params.get('error') ?? 'Default'
  const message = ERROR_MESSAGES[error] ?? ERROR_MESSAGES.Default

  return (
    <div className="flex flex-col flex-1 items-center justify-center min-h-[60vh] px-4 text-center">
      <p className="text-xs font-mono text-muted-foreground uppercase tracking-widest mb-3">
        Auth error
      </p>
      <h1 className="text-2xl font-semibold text-foreground mb-2">
        Authentication failed
      </h1>
      <p className="text-sm text-muted-foreground mb-6 max-w-sm">
        {message}
      </p>
      <Button nativeButton={false} nativeButton={false} render={<Link href="/auth/signin" />}>
        Try again
      </Button>
    </div>
  )
}

export default function AuthErrorPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col flex-1 items-center justify-center min-h-[60vh] px-4 text-center">
          <h1 className="text-2xl font-semibold text-foreground">
            Authentication failed
          </h1>
        </div>
      }
    >
      <ErrorContent />
    </Suspense>
  )
}
