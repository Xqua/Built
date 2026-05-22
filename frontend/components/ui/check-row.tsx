import * as React from "react"

import { cn } from "@/lib/utils"

type CheckState = "ok" | "warn" | "info"

interface CheckRowProps extends React.ComponentProps<"div"> {
  state?: CheckState
  text: string
  last?: boolean
}

function CheckRow({ className, state = "ok", text, last, ...props }: CheckRowProps) {
  const color =
    state === "ok"   ? "text-steel" :
    state === "warn" ? "text-oxide" :
    "text-ink-3"

  return (
    <div
      className={cn(
        "flex items-center gap-2.5 px-3.5 py-2.5",
        !last && "border-b border-rule-soft",
        className
      )}
      {...props}
    >
      <span className={cn("shrink-0", color)}>
        {state === "ok" && (
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4">
            <path d="M5 13l4 4L19 7" />
          </svg>
        )}
        {state === "warn" && (
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="1" fill="currentColor" />
            <path d="M12 7v4" />
          </svg>
        )}
        {state === "info" && (
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="12" cy="12" r="9" />
            <path d="M12 8v8M12 6h.01" />
          </svg>
        )}
      </span>
      <span className="text-[13px] text-ink-2 leading-snug">{text}</span>
    </div>
  )
}

export { CheckRow }
