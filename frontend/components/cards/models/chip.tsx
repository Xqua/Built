import * as React from "react"

import { cn } from "@/lib/utils"

interface CardModelChipProps extends React.ComponentProps<"a"> {
  title: string
  maker?: string
  format?: string
  glyph?: React.ReactNode
}

function CardModelChip({ className, title, maker, format, glyph, ...props }: CardModelChipProps) {
  return (
    <a
      className={cn(
        "flex items-center gap-2.5 px-3.5 py-2.5 rounded border border-rule bg-paper-2 hover:border-ink-2 transition-colors no-underline",
        className
      )}
      {...props}
    >
      {glyph ?? (
        <svg
          width="22" height="22" viewBox="0 0 24 24"
          fill="none" stroke="currentColor" strokeWidth="1.4"
          className="text-ink-2 shrink-0"
        >
          <polygon points="3 8 12 3 21 8 21 16 12 21 3 16 3 8" />
        </svg>
      )}
      <span className="flex-1 min-w-0 flex flex-col">
        <span className="font-serif text-[14.5px] font-medium text-ink truncate">{title}</span>
        <span className="font-mono text-[11.5px] text-ink-3 truncate">
          {maker}{format ? <> · {format}</> : null}
        </span>
      </span>
      <span className="text-ink-3 shrink-0">→</span>
    </a>
  )
}

export { CardModelChip }
