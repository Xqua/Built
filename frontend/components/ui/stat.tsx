import * as React from "react"

import { cn } from "@/lib/utils"

interface StatProps extends React.ComponentProps<"div"> {
  value: React.ReactNode
  label: string
  size?: "sm" | "md" | "lg"
  muted?: boolean
}

function Stat({ className, value, label, size = "md", muted, ...props }: StatProps) {
  const valueSize =
    size === "lg" ? "text-[40px]" :
    size === "sm" ? "text-[22px]" :
    "text-[28px]"

  return (
    <div className={className} {...props}>
      <div
        className={cn(
          "font-serif font-medium tabular-nums leading-none tracking-tight",
          valueSize,
          muted ? "text-ink-2" : "text-ink"
        )}
      >
        {value}
      </div>
      <div className="font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-3 mt-2">
        {label}
      </div>
    </div>
  )
}

interface StatGridProps extends React.ComponentProps<"div"> {
  cols?: 3 | 4 | 5 | 6
}

function StatGrid({ className, cols = 4, children, ...props }: StatGridProps) {
  return (
    <div
      className={cn(
        "grid",
        cols === 3 && "grid-cols-3",
        cols === 4 && "grid-cols-4",
        cols === 5 && "grid-cols-5",
        cols === 6 && "grid-cols-6",
        "[&>*]:py-5 [&>*]:pr-6 [&>*+*]:border-l [&>*+*]:border-rule-soft [&>*+*]:pl-6",
        className
      )}
      {...props}
    >
      {children}
    </div>
  )
}

export { Stat, StatGrid }
