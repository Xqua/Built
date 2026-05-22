import * as React from "react"

import { cn } from "@/lib/utils"

interface MobileTopBarProps extends React.ComponentProps<"div"> {
  title?: string
  subtitle?: string
  left?: React.ReactNode
  right?: React.ReactNode
  modal?: boolean
}

function MobileTopBar({ className, title, subtitle, left, right, modal, ...props }: MobileTopBarProps) {
  return (
    <div
      className={cn(
        "sticky top-0 z-10 px-3 py-2.5",
        "bg-[color-mix(in_oklab,_hsl(var(--paper))_88%,_transparent)] backdrop-blur",
        "border-b border-rule",
        "flex items-center gap-2.5",
        className
      )}
      {...props}
    >
      {left ?? (
        modal
          ? (
            <button type="button" className="px-2.5 py-1.5 rounded text-ink-2 border-0 bg-transparent text-sm">
              Cancel
            </button>
          )
          : (
            <button
              aria-label="Back"
              className="size-[30px] flex items-center justify-center rounded border border-rule bg-paper text-ink-2"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <path d="M15 5l-7 7 7 7" />
              </svg>
            </button>
          )
      )}
      <div className={cn("flex-1 min-w-0", modal && "text-center")}>
        {title && (
          <div className={cn(
            "text-[13px] truncate",
            modal ? "font-serif font-medium text-ink" : "font-semibold text-ink"
          )}>
            {title}
          </div>
        )}
        {subtitle && (
          <div className="font-mono text-[10px] text-ink-3 tracking-wide leading-[1.2] truncate">
            {subtitle}
          </div>
        )}
      </div>
      {right}
    </div>
  )
}

type TabKey = "home" | "browse" | "publish" | "builds" | "profile"

const TAB_ITEMS: [TabKey, string, React.ReactNode][] = [
  ["home",    "Home",    <path key="i" d="M3 11l9-7 9 7v9h-6v-6h-6v6H3z" />],
  ["browse",  "Browse",  <React.Fragment key="g"><circle cx="11" cy="11" r="7" /><line x1="16" y1="16" x2="21" y2="21" /></React.Fragment>],
  ["publish", "Publish", <path key="i" d="M12 5v14M5 12h14" />],
  ["builds",  "Builds",  <path key="i" d="M12 3v14M5 12l7 7 7-7" />],
  ["profile", "You",     <React.Fragment key="g"><circle cx="12" cy="9" r="4" /><path d="M4 21v-1a6 6 0 0 1 12 0v1" /></React.Fragment>],
]

interface MobileTabBarProps extends React.ComponentProps<"div"> {
  active?: TabKey
}

function MobileTabBar({ className, active = "home", ...props }: MobileTabBarProps) {
  return (
    <div
      role="tablist"
      className={cn(
        "absolute bottom-0 left-0 right-0 px-2 pt-2.5 pb-6",
        "bg-[color-mix(in_oklab,_hsl(var(--paper))_92%,_transparent)] backdrop-blur",
        "border-t border-rule grid grid-cols-5 gap-1",
        className
      )}
      {...props}
    >
      {TAB_ITEMS.map(([k, label, path]) => {
        const on = k === active
        return (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={on}
            className={cn(
              "bg-transparent border-0 px-1 py-1.5 cursor-pointer flex flex-col items-center gap-0.5",
              on ? "text-ink" : "text-ink-3"
            )}
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
              {path}
            </svg>
            <span className={cn("text-[10px]", on ? "font-semibold" : "font-medium")}>
              {label}
            </span>
          </button>
        )
      })}
    </div>
  )
}

export { MobileTopBar, MobileTabBar }
