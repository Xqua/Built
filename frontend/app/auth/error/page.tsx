import type { Metadata } from 'next'
import { AuthErrorClient } from './client'

export const metadata: Metadata = {
  title: 'Auth error — Built',
  robots: { index: false },
}

export default function AuthErrorPage() {
  return <AuthErrorClient />
}
