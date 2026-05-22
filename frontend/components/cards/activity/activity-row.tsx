import * as React from "react"

import { cn } from "@/lib/utils"
import { FedGlyph } from "@/components/layouts/fed-glyph"

const ACTIVITY_ICONS: Record<string, React.ReactNode> = {
  model:         <polygon points="3 8 12 3 21 8 21 16 12 21 3 16 3 8" />,
  buildActivity: <path d="M12 3v14M5 12l7 7 7-7" />,
  remixActivity: <path d="M4 4h6l2 4M14 16h6l-3-3M14 16l-3 3M4 4l16 16" />,
  follow:        <><circle cx="12" cy="9" r="4" /><path d="M4 21v-1a6 6 0 0 1 12 0v1" /></>,
  comment:       <path d="M4 5h16v12H7l-3 3z" />,
  pinActivity:   <path d="M12 3v6M8 9h8l-2 5h-4z M12 14v7" />,
  mention:       <><circle cx="12" cy="12" r="9" /><path d="M12 7v6a2 2 0 0 0 4 0v-1a4 4 0 1 0-3 3.9" /></>,
  boost:         <path d="M17 1l4 4-4 4M21 5H9a5 5 0 0 0-5 5v2M7 23l-4-4 4-4M3 19h12a5 5 0 0 0 5-5v-2" />,
}

const ACTIVITY_TONE: Record<string, string> = {
  buildActivity: "text-oxide",
  pinActivity:   "text-oxide",
  mention:       "text-steel",
}

interface ActivityIconProps extends React.ComponentProps<"span"> {
  kind: string
  compact?: boolean
}

function ActivityIcon({ kind, compact, className, ...props }: ActivityIconProps) {
  const tone = ACTIVITY_TONE[kind] ?? "text-ink-2"
  return (
    <span
      className={cn(
        "inline-flex items-center justify-center shrink-0 rounded border border-rule bg-paper",
        compact ? "size-[22px] [&_svg]:size-[11px]" : "size-7",
        tone,
        className
      )}
      {...props}
    >
      <svg
        width="14" height="14" viewBox="0 0 24 24"
        fill="none" stroke="currentColor" strokeWidth="1.5"
      >
        {ACTIVITY_ICONS[kind]}
      </svg>
    </span>
  )
}

interface CardActivityRowProps extends React.ComponentProps<"div"> {
  kind: string
  text: React.ReactNode
  when?: string
  remote?: boolean
  last?: boolean
  compact?: boolean
}

function CardActivityRow({ className, kind, text, when, remote, last, compact, ...props }: CardActivityRowProps) {
  return (
    <div
      className={cn(
        "flex gap-2.5 items-start py-2.5",
        !last && "border-b border-rule-soft",
        className
      )}
      {...props}
    >
      <ActivityIcon kind={kind} compact={compact} />
      <div className="flex-1 text-[13px] text-ink-2 leading-snug">
        <div className="flex items-center gap-2">
          <span className="flex-1">{text}</span>
          {remote && <FedGlyph size="sm" />}
        </div>
        {when && (
          <div className="font-mono text-[11px] text-ink-3 mt-0.5">{when}</div>
        )}
      </div>
    </div>
  )
}

export { CardActivityRow, ActivityIcon, ACTIVITY_ICONS }
