// Route: /moderation — public moderation log
import type { Metadata } from 'next'
import { getModerationLog } from '@/lib/sdk'
import { ModerationLogClient } from './client'

export const metadata: Metadata = {
  title: 'Moderation Log — Built',
  description: 'Public record of moderation actions on this server.',
  robots: { index: true },
}

export default async function ModerationLogPage() {
  let initialLog: unknown = null
  try {
    const { data } = await getModerationLog({ page_size: 20 })
    initialLog = data
  } catch {
    // Backend unreachable — client handles
  }

  return <ModerationLogClient initialLog={initialLog} />
}
