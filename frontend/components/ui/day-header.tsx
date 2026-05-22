import * as React from "react"

import { cn } from "@/lib/utils"
import { Eyebrow } from "@/components/ui/eyebrow"

interface DayHeaderProps extends React.ComponentProps<"header"> {
  label: string
}

function DayHeader({ className, label, ...props }: DayHeaderProps) {
  return (
    <header
      className={cn("flex items-center gap-3.5 pt-6 pb-3.5", className)}
      {...props}
    >
      <Eyebrow>{label}</Eyebrow>
      <span className="flex-1 h-px bg-rule" />
    </header>
  )
}

export { DayHeader }
