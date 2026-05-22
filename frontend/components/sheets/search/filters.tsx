// use client: ViewToggle defines inline click handlers
"use client"

import * as React from "react"

import { cn } from "@/lib/utils"
import { Eyebrow } from "@/components/ui/eyebrow"

// ── FilterGroup ────────────────────────────────────────────────────────────

interface FilterGroupProps extends React.ComponentProps<"section"> {
  label: string
  applied?: number
  sample?: string
}

function FilterGroup({ className, label, applied, sample, children, ...props }: FilterGroupProps) {
  return (
    <section className={cn("mb-5 pb-5 border-b border-rule-soft", className)} {...props}>
      <header className="flex justify-between items-baseline mb-2.5">
        <Eyebrow>
          {label}
          {applied != null && (
            <span className="ml-1.5 text-steel tabular-nums">{applied}</span>
          )}
        </Eyebrow>
        {sample && <span className="text-[10.5px] text-ink-3">{sample}</span>}
      </header>
      {children}
    </section>
  )
}

// ── FilterRow ──────────────────────────────────────────────────────────────

interface FilterRowProps extends React.ComponentProps<"label"> {
  label: string
  count?: number
  checked?: boolean
  more?: boolean
}

function FilterRow({ className, label, count, checked, more, ...props }: FilterRowProps) {
  return (
    <label className={cn("flex items-center gap-2 py-[5px] cursor-pointer text-[13px]", className)} {...props}>
      <input
        type="checkbox"
        checked={checked}
        onChange={() => {}} // visual-only — parent controls state via checked prop
        className="sr-only"
        readOnly
      />
      <span
        className={cn(
          "inline-flex items-center justify-center size-[14px] shrink-0 border-[1.4px] rounded",
          checked ? "border-ink bg-ink" : "border-rule bg-paper"
        )}
      >
        {checked && (
          <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="hsl(var(--paper))" strokeWidth="3.6">
            <path d="M5 13l4 4L19 7" />
          </svg>
        )}
      </span>
      <span className={cn("flex-1", more ? "text-ink-3 font-mono" : "text-ink-2")}>
        {more ? `+ ${label}` : label}
      </span>
      {!more && count != null && (
        <span className="font-mono tabular-nums text-[11px] text-ink-3">{count}</span>
      )}
    </label>
  )
}

// ── FilterToggle ───────────────────────────────────────────────────────────

interface FilterToggleProps extends React.ComponentProps<"label"> {
  label: string
  on?: boolean
  count?: number
}

function FilterToggle({ className, label, on, count, ...props }: FilterToggleProps) {
  return (
    <label className={cn("flex items-center gap-2.5 py-[5px] cursor-pointer text-[13px]", className)} {...props}>
      <input
        type="checkbox"
        checked={on}
        onChange={() => {}} // visual-only — parent controls state via on prop
        className="sr-only"
        readOnly
      />
      <span
        className={cn(
          "inline-flex items-center w-[26px] h-[14px] rounded-full p-px",
          on ? "bg-ink" : "bg-rule"
        )}
      >
        <span
          className={cn(
            "block size-[12px] rounded-full bg-paper transition-transform",
            on ? "translate-x-[12px]" : "translate-x-0"
          )}
        />
      </span>
      <span className="flex-1 text-ink-2">{label}</span>
      {count != null && (
        <span className="font-mono tabular-nums text-[11px] text-ink-3">{count}</span>
      )}
    </label>
  )
}

// ── DimRange ───────────────────────────────────────────────────────────────

interface DimRangeProps extends React.ComponentProps<"div"> {
  label: string
  minV?: number
  maxV?: number
}

function DimRange({ className, label, minV = 0, maxV = 100, ...props }: DimRangeProps) {
  return (
    <div className={cn("pt-1 pb-3", className)} {...props}>
      <div className="flex justify-between mb-2">
        <span className="text-[12.5px] text-ink-2">{label}</span>
        <span className="font-mono tabular-nums text-[11px] text-ink-3">{minV} – {maxV}</span>
      </div>
      <div className="relative h-1 bg-rule-soft rounded">
        <div className="absolute left-[12%] right-[32%] inset-y-0 bg-ink" />
        <span className="absolute left-[12%] top-[-4px] -translate-x-1/2 size-3 rounded-full bg-paper border-[1.5px] border-ink" />
        <span className="absolute left-[68%] top-[-4px] -translate-x-1/2 size-3 rounded-full bg-paper border-[1.5px] border-ink" />
      </div>
    </div>
  )
}

// ── ViewToggle ─────────────────────────────────────────────────────────────

interface ViewToggleProps extends Omit<React.ComponentProps<"div">, "onChange"> {
  value?: "grid" | "list"
  onChange?: (v: "grid" | "list") => void
}

function ViewToggle({ className, value = "grid", onChange, ...props }: ViewToggleProps) {
  function btn(name: "grid" | "list", ariaLabel: string, path: React.ReactNode) {
    const on = value === name
    return (
      <button
        key={name}
        type="button"
        aria-label={ariaLabel}
        onClick={() => onChange?.(name)}
        className={cn(
          "size-[30px] inline-flex items-center justify-center cursor-pointer",
          on ? "bg-ink text-paper" : "bg-paper text-ink-3 hover:text-ink"
        )}
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
          {path}
        </svg>
      </button>
    )
  }

  return (
    <div className={cn("inline-flex border border-rule rounded overflow-hidden", className)} {...props}>
      {btn("grid", "Grid", <><rect x="3" y="3" width="7" height="7" /><rect x="14" y="3" width="7" height="7" /><rect x="3" y="14" width="7" height="7" /><rect x="14" y="14" width="7" height="7" /></>)}
      {btn("list", "List", <><line x1="3" y1="6" x2="21" y2="6" /><line x1="3" y1="12" x2="21" y2="12" /><line x1="3" y1="18" x2="21" y2="18" /></>)}
    </div>
  )
}

export { FilterGroup, FilterRow, FilterToggle, DimRange, ViewToggle }
