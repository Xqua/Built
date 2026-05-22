import * as React from "react"
import Link from "next/link"

import { cn } from "@/lib/utils"
import { Eyebrow } from "@/components/ui/eyebrow"

interface NavGroupProps extends React.ComponentProps<"div"> {
  label?: string
  right?: React.ReactNode
}

function NavGroup({ className, label, right, children, ...props }: NavGroupProps) {
  return (
    <div className={cn("mb-6", className)} {...props}>
      {label && (
        <header className="flex justify-between items-baseline mb-2 pb-1.5">
          <Eyebrow>{label}</Eyebrow>
          {right}
        </header>
      )}
      <div className="flex flex-col gap-px">{children}</div>
    </div>
  )
}

interface NavLinkProps extends Omit<React.ComponentProps<typeof Link>, "href"> {
  href?: string
  active?: boolean
  label: string
  sub?: string
  icon?: React.ReactNode
  count?: string | number
  badge?: boolean
  muted?: boolean
}

function NavLink({ className, href = "#", active, label, sub, icon, count, badge, muted, ...props }: NavLinkProps) {
  return (
    <Link
      href={href}
      className={cn(
        "flex items-center gap-2.5 px-2.5 py-2 rounded border-l-2 transition-colors no-underline",
        active
          ? "bg-paper-2 border-ink text-ink"
          : [
              "border-transparent",
              muted ? "text-ink-3" : "text-ink-2",
              "hover:text-ink hover:bg-paper-2/60",
            ],
        className
      )}
      {...props}
    >
      {icon && (
        <span className="w-[18px] shrink-0 inline-flex text-current">{icon}</span>
      )}
      <span className="flex-1 min-w-0">
        <span className="block text-sm leading-tight">{label}</span>
        {sub && (
          <span className="block font-mono text-[10.5px] text-ink-3 tracking-wide">{sub}</span>
        )}
      </span>
      {count !== undefined && (
        <span
          className={cn(
            "font-mono text-[11px]",
            badge
              ? "bg-oxide text-oxide-fg rounded px-1.5"
              : "text-ink-3 tabular-nums"
          )}
        >
          {count}
        </span>
      )}
    </Link>
  )
}

export { NavGroup, NavLink }
