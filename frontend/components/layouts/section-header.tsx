import * as React from "react"
import { cn } from "@/lib/utils"

interface SectionHeaderProps {
  title: React.ReactNode
  subtitle?: string
  right?: React.ReactNode
  className?: string
  gap?: boolean  // whether to add section-gap top padding
}

function SectionHeader({ title, subtitle, right, className, gap }: SectionHeaderProps) {
  return (
    <header className={cn("section-header", gap && "section-gap", className)}>
      <div className="flex items-baseline gap-3.5">
        <h2 className="text-title m-0">{title}</h2>
        {subtitle && (
          <span className="font-mono text-[12px] text-ink-3">{subtitle}</span>
        )}
      </div>
      {right}
    </header>
  )
}

export { SectionHeader }
