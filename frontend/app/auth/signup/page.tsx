import type { Metadata } from 'next'
import { SignUpClient } from './client'

export const metadata: Metadata = {
  title: 'Sign up — Built',
  robots: { index: false },
}

export default function SignUpPage() {
  return <SignUpClient />
}
