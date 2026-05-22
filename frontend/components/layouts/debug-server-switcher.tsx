'use client'

import * as React from 'react'
import { getDebugServers, getDebugDomain, switchToServer } from '@/lib/debug-server'

export function DebugServerSwitcher() {
  const servers = getDebugServers()
  const [activeDomain, setActiveDomain] = React.useState<string | null>(null)

  React.useEffect(() => {
    setActiveDomain(getDebugDomain())
  }, [])

  if (servers.length === 0) return null

  const current = servers.find(s => s.domain === activeDomain) ?? servers[0]

  return (
    <span className="flex items-center gap-1.5 ml-2">
      <span className="text-ink-3 select-none">·</span>
      <select
        value={current.domain}
        onChange={e => {
          const next = servers.find(s => s.domain === e.target.value)
          if (next && next.domain !== current.domain) {
            switchToServer(next).catch(err => {
              // Restore the select to its previous value so the UI doesn't
              // claim we switched when we didn't.
              setActiveDomain(current.domain)
              // eslint-disable-next-line no-alert
              alert(`Failed to switch instance: ${err instanceof Error ? err.message : String(err)}`)
            })
          }
        }}
        className="bg-transparent border border-rule rounded text-xs text-ink-2 px-1 py-0.5 cursor-pointer hover:border-ink-3 focus:outline-none focus:border-ink-2 font-mono"
      >
        {servers.map(s => (
          <option key={s.domain} value={s.domain}>
            {s.label}
          </option>
        ))}
      </select>
    </span>
  )
}
