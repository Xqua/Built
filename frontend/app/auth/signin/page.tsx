import type { Metadata } from 'next'
import { SignInClient } from './client'

export const metadata: Metadata = {
  title: 'Sign in — Built',
  robots: { index: false },
}

export default function SignInPage() {
  return <SignInClient />
}
