// uses browser events (onClick, onSubmit), react-hook-form for credentials form
'use client'

import Link from 'next/link'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { signIn } from 'next-auth/react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ROUTES } from '@/lib/constants'

function GitHubIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 24 24"
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M12 0C5.37 0 0 5.373 0 12c0 5.303 3.438 9.8 8.205 11.387.6.113.82-.258.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61-.546-1.387-1.333-1.756-1.333-1.756-1.089-.745.083-.729.083-.729 1.205.084 1.839 1.237 1.839 1.237 1.07 1.834 2.807 1.304 3.492.997.107-.775.418-1.305.762-1.604-2.665-.305-5.467-1.334-5.467-5.931 0-1.311.469-2.381 1.236-3.221-.124-.303-.535-1.524.117-3.176 0 0 1.008-.322 3.301 1.23A11.509 11.509 0 0112 5.803c1.02.005 2.047.138 3.006.404 2.291-1.552 3.297-1.23 3.297-1.23.653 1.653.242 2.874.118 3.176.77.84 1.235 1.911 1.235 3.221 0 4.609-2.807 5.624-5.479 5.921.43.372.823 1.102.823 2.222 0 1.606-.015 2.896-.015 3.286 0 .315.216.694.825.576C20.565 21.795 24 17.298 24 12c0-6.627-5.373-12-12-12z" />
    </svg>
  )
}

const credentialsSchema = z.object({
  username: z.string().min(1, 'Username is required'),
  password: z.string().min(1, 'Password is required'),
})

type CredentialsValues = z.infer<typeof credentialsSchema>

export function SignInClient() {
  const form = useForm<CredentialsValues>({
    resolver: zodResolver(credentialsSchema),
    defaultValues: { username: '', password: '' },
  })

  async function onSubmit(values: CredentialsValues) {
    const result = await signIn('credentials', {
      username: values.username,
      password: values.password,
      callbackUrl: ROUTES.home,
      redirect: false,
    })
    if (result?.error) {
      form.setError('root', { message: 'Invalid username or password.' })
    } else if (result?.url) {
      window.location.href = result.url
    }
  }

  return (
    <div className="flex flex-col flex-1 items-center justify-center min-h-[60vh] px-4">
      <div className="w-full max-w-sm space-y-8">
        {/* Heading */}
        <div className="text-center space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Sign in to Built
          </h1>
          <p className="text-sm text-ink-3">
            Share, remix, and build on FreeCAD models.
          </p>
        </div>

        {/* GitHub OAuth button */}
        <div className="space-y-3">
          <Button
            className="w-full gap-2"
            size="lg"
            onClick={() => signIn('github', { callbackUrl: ROUTES.home })}
          >
            <GitHubIcon className="size-4" />
            Continue with GitHub
          </Button>
        </div>

        {/* Separator */}
        <div className="flex items-center gap-3">
          <div className="flex-1 h-px bg-border" />
          <span className="text-xs text-ink-3">or</span>
          <div className="flex-1 h-px bg-border" />
        </div>

        {/* Credentials form */}
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="username">Username</Label>
            <Input
              id="username"
              type="text"
              autoComplete="username"
              {...form.register('username')}
            />
            {form.formState.errors.username && (
              <p className="text-sm text-oxide">{form.formState.errors.username.message}</p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              autoComplete="current-password"
              {...form.register('password')}
            />
            {form.formState.errors.password && (
              <p className="text-sm text-oxide">{form.formState.errors.password.message}</p>
            )}
          </div>
          {form.formState.errors.root && (
            <p className="text-sm text-oxide">{form.formState.errors.root.message}</p>
          )}
          <Button type="submit" className="w-full" size="lg" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>

        {/* Signup link */}
        <p className="text-center text-sm text-ink-3">
          New here?{' '}
          <Link
            href="/auth/signup"
            className="hover:text-ink underline underline-offset-4 transition-colors"
          >
            Sign up
          </Link>
        </p>

        {/* Footer */}
        <p className="text-center text-xs text-ink-3">
          <Link
            href={ROUTES.home}
            className="hover:text-ink underline underline-offset-4 transition-colors"
          >
            Use it without an account
          </Link>
        </p>
      </div>
    </div>
  )
}
