import { redirect } from 'next/navigation'
import { getSessionToken } from '@/lib/auth'

export default async function AuthLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const token = await getSessionToken()
  if (!token) {
    redirect('/auth/signin')
  }
  return <>{children}</>
}
