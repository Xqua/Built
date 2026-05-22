import * as React from "react"

import { cn } from "@/lib/utils"
import { Input } from "@/components/ui/input"

type LinkIconKind = "globe" | "mastodon" | "git" | "rss"

const LINK_ICONS: Record<LinkIconKind, React.ReactNode> = {
  globe:    <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></>,
  mastodon: <path d="M5 10c0-3 2-5 7-5s7 2 7 5v4c0 3-3 5-7 5-2 0-4-1-4-1M9 11v-3M14 11v-3" />,
  git:      <><circle cx="6" cy="6" r="2" /><circle cx="6" cy="18" r="2" /><circle cx="18" cy="14" r="2" /><path d="M6 8v8M6 12h10a2 2 0 0 0 2-2v0" /></>,
  rss:      <><path d="M4 11a9 9 0 0 1 9 9M4 4a16 16 0 0 1 16 16" /><circle cx="5" cy="19" r="1.5" fill="currentColor" /></>,
}

function LinkIco({ kind }: { kind: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
      {LINK_ICONS[kind as LinkIconKind]}
    </svg>
  )
}

interface ProfileLinkProps extends React.ComponentProps<"a"> {
  icon?: string
  label?: string
}

function ProfileLink({ className, icon = "globe", label, children, ...props }: ProfileLinkProps) {
  return (
    <a
      className={cn(
        "inline-flex items-center gap-1.5 text-ink-2 border-b border-rule-soft hover:text-ink hover:border-ink-2 no-underline",
        className
      )}
      {...props}
    >
      <span className="text-ink-3 inline-flex"><LinkIco kind={icon} /></span>
      {label ?? children}
    </a>
  )
}

interface LinkRowProps extends React.ComponentProps<"div"> {
  icon?: string
  url?: string
  label?: string
  verified?: boolean
  onRemove?: () => void
}

function LinkRow({ className, icon = "globe", url, label, verified, onRemove, ...props }: LinkRowProps) {
  return (
    <div
      className={cn(
        "grid grid-cols-[auto_1fr_1.6fr_auto] gap-2.5 items-center px-2.5 py-2 border-b border-rule-soft",
        className
      )}
      {...props}
    >
      <span className="text-ink-3"><LinkIco kind={icon} /></span>
      <Input defaultValue={label} className="h-8" />
      <Input defaultValue={url} className="h-8 font-mono text-xs" />
      <div className="flex items-center gap-1.5">
        {verified && (
          <span className="font-mono text-[10px] text-steel uppercase tracking-wide">verified</span>
        )}
        <button
          type="button"
          onClick={onRemove}
          className="bg-transparent border-0 text-ink-3 hover:text-ink cursor-pointer p-1 font-mono text-[11px]"
        >
          remove
        </button>
      </div>
    </div>
  )
}

export { ProfileLink, LinkRow, LinkIco }
