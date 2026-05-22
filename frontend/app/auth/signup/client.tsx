// use client: react-hook-form requires browser context
"use client"

import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { signIn } from 'next-auth/react'
import { signup } from '@/lib/sdk'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ROUTES } from '@/lib/constants'

const schema = z.object({
  username: z.string()
    .min(2, 'Must be at least 2 characters')
    .max(30, 'Must be 30 characters or less')
    .regex(/^[a-z0-9][a-z0-9_-]*[a-z0-9]$/, 'Lowercase letters, numbers, hyphens and underscores only'),
  display_name: z.string().min(1, 'Display name is required').max(200),
  password: z.string().min(12, 'Must be at least 12 characters'),
})

type SignUpValues = z.infer<typeof schema>

export function SignUpClient() {
  const router = useRouter()
  const form = useForm<SignUpValues>({
    resolver: zodResolver(schema),
    defaultValues: { username: '', display_name: '', password: '' },
  })

  async function onSubmit(values: SignUpValues) {
    try {
      const result = await signup({
        username: values.username,
        display_name: values.display_name,
        password: values.password,
      })
      if (result?.data?.access_token) {
        const signInResult = await signIn('credentials', {
          username: values.username,
          password: values.password,
          callbackUrl: ROUTES.home,
          redirect: false,
        })
        if (signInResult?.url) {
          window.location.href = signInResult.url
        } else {
          window.location.href = ROUTES.home
        }
      } else {
        form.setError('root', { message: 'Sign up failed. That username may already be taken.' })
      }
    } catch (err) {
      form.setError('root', { message: err instanceof Error ? err.message : 'Sign up failed. Please try again.' })
    }
  }

  return (
    <div className="flex flex-col flex-1 items-center justify-center min-h-[60vh] px-4">
      <div className="w-full max-w-sm space-y-8">
        <div className="text-center space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            Create an account
          </h1>
          <p className="text-sm text-ink-3">
            Share, remix, and build on FreeCAD models.
          </p>
        </div>

        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="username">Username</Label>
            <Input id="username" {...form.register('username')} placeholder="your-handle" autoComplete="username" />
            {form.formState.errors.username && (
              <p className="text-sm text-oxide">{form.formState.errors.username.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="display_name">Display name</Label>
            <Input id="display_name" {...form.register('display_name')} placeholder="Your Name" autoComplete="name" />
            {form.formState.errors.display_name && (
              <p className="text-sm text-oxide">{form.formState.errors.display_name.message}</p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="password">Password</Label>
            <Input id="password" type="password" {...form.register('password')} placeholder="12+ characters" autoComplete="new-password" />
            {form.formState.errors.password && (
              <p className="text-sm text-oxide">{form.formState.errors.password.message}</p>
            )}
          </div>

          {form.formState.errors.root && (
            <p className="text-sm text-oxide">{form.formState.errors.root.message}</p>
          )}

          <Button type="submit" className="w-full" size="lg" disabled={form.formState.isSubmitting}>
            {form.formState.isSubmitting ? 'Creating account…' : 'Sign up'}
          </Button>
        </form>

        <p className="text-center text-sm text-ink-3">
          Already have an account?{' '}
          <Link
            href={ROUTES.signin}
            className="hover:text-ink underline underline-offset-4 transition-colors"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  )
}
