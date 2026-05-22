import * as React from "react"

import { cn } from "@/lib/utils"

function DimList({ className, children, ...props }: React.ComponentProps<"dl">) {
  return (
    <dl
      className={cn(
        "grid grid-cols-[max-content_1fr] gap-x-3.5 gap-y-1 font-mono text-[12px] tabular-nums",
        className
      )}
      {...props}
    >
      {children}
    </dl>
  )
}

interface DimRowProps {
  label: string
  className?: string
  children: React.ReactNode
}

function DimRow({ label, className, children }: DimRowProps) {
  return (
    <>
      <dt className={cn("text-ink-3 uppercase text-[10.5px] tracking-[0.04em] pt-[2px]", className)}>
        {label}
      </dt>
      <dd className="text-ink m-0">{children}</dd>
    </>
  )
}

export { DimList, DimRow }
