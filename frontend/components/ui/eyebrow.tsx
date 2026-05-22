import * as React from "react"

import { cn } from "@/lib/utils"

function Eyebrow({
  className,
  as: Tag = "span",
  ...props
}: React.ComponentProps<"span"> & { as?: React.ElementType }) {
  return (
    <Tag
      className={cn(
        "font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-3",
        className
      )}
      {...props}
    />
  )
}

export { Eyebrow }
