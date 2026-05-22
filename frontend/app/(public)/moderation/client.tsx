// use client: TanStack Query for pagination
"use client"

import { useQuery } from '@tanstack/react-query'
import { getModerationLog } from '@/lib/sdk'

interface LogEntry {
  id: number
  action: string
  target_uri?: string
  target_domain?: string
  reason?: string
  moderator_id: string
  created_at: string
}

function ActionBadge({ action }: { action: string }) {
  const colors: Record<string, string> = {
    suspend_actor: 'bg-oxide/10 text-oxide border-oxide/20',
    limit_actor: 'bg-paper-2 text-ink-2 border-rule',
    defederate_domain: 'bg-oxide/20 text-oxide border-oxide/30',
    unsuspend_actor: 'bg-paper-2 text-ink-3 border-rule',
  }
  return (
    <span className={`font-mono text-[11px] px-1.5 py-0.5 rounded border ${colors[action] ?? 'bg-paper-2 border-rule text-ink-3'}`}>
      {action.replace(/_/g, ' ')}
    </span>
  )
}

function formatDate(iso: string) {
  try {
    return new Date(iso).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })
  } catch {
    return iso
  }
}

function extractUsername(uri: string) {
  const m = uri.match(/\/users\/([^/]+)/)
  return m ? `@${m[1]}` : uri
}

interface Props {
  initialLog: unknown
}

export function ModerationLogClient({ initialLog }: Props) {
  const { data } = useQuery({
    queryKey: ['moderation', 'log'],
    queryFn: () => getModerationLog({ page_size: 50 }),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    initialData: initialLog as any,
  })

  const raw = (data as { data?: Record<string, unknown> } | undefined)?.data ?? data
  const entries: LogEntry[] = (() => {
    if (!raw || typeof raw !== 'object') return []
    const arr = (raw as Record<string, unknown>).items
    return Array.isArray(arr) ? arr as LogEntry[] : []
  })()

  return (
    <div className="container-page py-8">
      <h1 className="text-hero tracking-tight mb-2">Moderation Log</h1>
      <p className="text-ink-3 text-[14px] mb-8">
        Public record of moderation actions taken on this server. Updated in real time.
      </p>

      {entries.length === 0 ? (
        <p className="text-ink-3 text-[14px]">No moderation actions recorded yet.</p>
      ) : (
        <div className="divide-y divide-rule border border-rule rounded overflow-hidden">
          {entries.map((entry) => (
            <div key={entry.id} className="px-5 py-4 bg-paper flex flex-wrap gap-3 items-start">
              <div className="flex-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-1">
                  <ActionBadge action={entry.action} />
                  {entry.target_uri && (
                    <span className="font-mono text-[12px] text-ink">
                      {extractUsername(entry.target_uri)}
                    </span>
                  )}
                  {entry.target_domain && (
                    <span className="font-mono text-[12px] text-ink">{entry.target_domain}</span>
                  )}
                </div>
                {entry.reason && (
                  <p className="text-[13px] text-ink-2 mt-1">{entry.reason}</p>
                )}
                <p className="text-[11px] text-ink-4 mt-1 font-mono">
                  by {extractUsername(entry.moderator_id)} · {formatDate(entry.created_at)}
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
