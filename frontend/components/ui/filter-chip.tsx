// use client: TagChip, AppliedChip, and SearchScopeChip are interactive buttons with onClick handlers
"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

interface TagChipProps extends React.ComponentProps<"button"> {
  on?: boolean
  muted?: boolean
  label?: string
  count?: number
}

function TagChip({ className, on, muted, label, count, children, ...props }: TagChipProps) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex items-center gap-1.5 px-[7px] py-[3px] rounded border font-mono text-[11.5px]",
        on
          ? "bg-ink text-paper border-ink"
          : muted
            ? "bg-transparent text-ink-3 border-rule-soft border-dashed"
            : "bg-transparent text-ink-2 border-rule hover:border-ink-2",
        className
      )}
      {...props}
    >
      {label ?? children}
      {count !== undefined && (
        <span className={cn(on ? "text-paper/70" : "text-ink-3", "tabular-nums")}>
          {count}
        </span>
      )}
    </button>
  )
}

interface AppliedChipProps extends React.ComponentProps<"span"> {
  label?: string
  onRemove?: () => void
}

function AppliedChip({ className, label, onRemove, children, ...props }: AppliedChipProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 px-2 py-[3px] rounded border border-rule bg-paper-2 font-mono text-[11.5px] text-ink-2",
        className
      )}
      {...props}
    >
      {label ?? children}
      <button
        type="button"
        aria-label="Remove filter"
        onClick={onRemove}
        className="text-ink-3 hover:text-ink bg-transparent border-0 cursor-pointer p-0"
      >
        ×
      </button>
    </span>
  )
}

interface SearchScopeChipProps extends React.ComponentProps<"button"> {
  on?: boolean
}

function SearchScopeChip({ className, on, children, ...props }: SearchScopeChipProps) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex items-center h-8 px-3.5 rounded border text-sm font-sans cursor-pointer",
        on
          ? "bg-ink text-paper border-ink"
          : "bg-paper-2 text-ink-2 border-rule hover:border-ink-2",
        className
      )}
      {...props}
    >
      {children}
    </button>
  )
}

export { TagChip, AppliedChip, SearchScopeChip }
