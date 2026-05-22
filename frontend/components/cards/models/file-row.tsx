// use client: onClick download handler uses fetch + blob URL
"use client"

import * as React from "react"
import { useState } from "react"

import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"

function FileGlyph({ className }: { className?: string }) {
  return (
    <svg width="20" height="22" viewBox="0 0 20 22" className={cn("shrink-0 text-ink-2", className)}>
      <path d="M2 2 h10 l6 6 v12 a1 1 0 0 1 -1 1 h-15 a1 1 0 0 1 -1 -1 v-17 a1 1 0 0 1 1 -1 z" fill="none" stroke="currentColor" strokeWidth="1" />
      <path d="M12 2 v6 h6" fill="none" stroke="currentColor" strokeWidth="1" />
    </svg>
  )
}

interface CardModelFileRowProps extends React.ComponentProps<"div"> {
  name: string
  sub?: string
  size?: string
  badge?: string
  icon?: React.ReactNode
  last?: boolean
  actionHref?: string
  /** Filename passed to the `download` attribute — triggers save-as instead of browser navigation. */
  downloadFilename?: string
}

function CardModelFileRow({ className, name, sub, size, badge, icon, last, actionHref = "#", downloadFilename, ...props }: CardModelFileRowProps) {
  const [loading, setLoading] = useState(false)

  async function handleDownload() {
    const url = actionHref
    if (!url || url === '#') return
    setLoading(true)
    try {
      // fetch() sends Accept: */* by default — the backend requires this to serve the binary
      const res = await fetch(url)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const blob = await res.blob()
      const objectUrl = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = objectUrl
      a.download = downloadFilename ?? name
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(objectUrl)
    } catch (err) {
      console.error('Download failed:', err)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div
      className={cn(
        "flex items-center gap-3 px-4 py-2.5",
        !last && "border-b border-rule-soft",
        className
      )}
      {...props}
    >
      {icon ?? <FileGlyph />}
      <div className="flex-1 min-w-0">
        <div className="font-mono text-[13px] text-ink truncate">{name}</div>
        {sub && <div className="text-[11px] text-ink-3">{sub}</div>}
      </div>
      {badge && (
        <Badge size="sm" variant="steel">{badge}</Badge>
      )}
      {size && (
        <span className="font-mono text-[11px] text-ink-3">{size}</span>
      )}
      <button
        type="button"
        onClick={handleDownload}
        disabled={loading || actionHref === '#'}
        aria-label={`Download ${name}`}
        className="inline-flex items-center justify-center size-7 rounded border border-rule text-ink-2 hover:border-ink-2 hover:text-ink disabled:opacity-40 disabled:cursor-not-allowed"
      >
        {loading ? (
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="animate-spin">
            <circle cx="12" cy="12" r="10" strokeOpacity="0.25" />
            <path d="M12 2a10 10 0 0 1 10 10" />
          </svg>
        ) : (
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M12 3v14M5 12l7 7 7-7" />
          </svg>
        )}
      </button>
    </div>
  )
}

export { CardModelFileRow, FileGlyph }
