import * as React from "react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { copy } from "@/lib/copy"

interface SaveBarProps extends React.ComponentProps<"div"> {
  title?: string
  subtitle?: string
  actions?: React.ReactNode
}

function SaveBar({ className, title = copy.settings.unsavedChanges, subtitle, actions, ...props }: SaveBarProps) {
  return (
    <div
      className={cn(
        "sticky bottom-4 mt-9 px-[18px] py-3.5 rounded bg-ink text-paper shadow-[0_12px_32px_rgba(0,0,0,0.18)] flex justify-between items-center",
        className
      )}
      {...props}
    >
      <div className="text-[13.5px]">
        <strong className="font-semibold">{title}</strong>
        {subtitle && (
          <span className="text-paper/70 ml-2.5">{subtitle}</span>
        )}
      </div>
      <div className="flex gap-2">
        {actions ?? (
          <>
            <Button
              variant="ghost"
              size="sm"
              className="text-paper border border-paper/30 hover:bg-paper/10"
            >
              {copy.settings.discard}
            </Button>
            <Button
              size="sm"
              className="bg-paper text-ink border-paper hover:bg-paper/90"
            >
              {copy.settings.saveChanges}
              <span className="font-mono text-[11px] opacity-60 ml-1.5">{copy.settings.saveShortcut}</span>
            </Button>
          </>
        )}
      </div>
    </div>
  )
}

export { SaveBar }
