import * as React from "react"

import { cn } from "@/lib/utils"

interface CardModelVersionRowProps extends React.ComponentProps<"div"> {
  tag: string
  note: string
  date: string
  last?: boolean
}

function CardModelVersionRow({ className, tag, note, date, last, ...props }: CardModelVersionRowProps) {
  return (
    <div
      className={cn(
        "flex gap-3 px-4 py-2.5 items-start",
        !last && "border-b border-rule-soft",
        className
      )}
      {...props}
    >
      <span className="font-mono text-[11px] text-steel pt-0.5 tracking-wide w-[50px] shrink-0">
        {tag}
      </span>
      <div className="flex-1 min-w-0">
        <div className="text-[13px] text-ink leading-snug">{note}</div>
        <div className="font-mono text-[11px] text-ink-3 mt-0.5">{date}</div>
      </div>
    </div>
  )
}

export { CardModelVersionRow }
