import * as React from "react"

import { cn } from "@/lib/utils"
import { Label } from "@/components/ui/label"

interface FieldProps extends Omit<React.ComponentProps<"div">, "id"> {
  label: string
  hint?: string
  required?: boolean
  inline?: boolean
  id?: string
  children: React.ReactNode
}

function Field({ className, label, hint, required, inline, id, children, ...props }: FieldProps) {
  if (inline) {
    return (
      <div
        className={cn("mb-5 grid grid-cols-[260px_1fr] gap-x-6 items-center", className)}
        {...props}
      >
        <Label htmlFor={id}>
          {label}
          {required && <span className="text-oxide ml-1">·</span>}
          {hint && <div className="mt-1 text-xs text-ink-3 font-normal max-w-[460px]">{hint}</div>}
        </Label>
        <div>{children}</div>
      </div>
    )
  }

  return (
    <div className={cn("mb-5", className)} {...props}>
      <div className="flex justify-between items-start mb-2">
        <Label
          htmlFor={id}
          className="text-[11px] font-medium uppercase tracking-[0.14em] text-ink-3 font-mono"
        >
          {label}
          {required && <span className="text-oxide ml-1">·</span>}
        </Label>
        {hint && (
          <span className="text-xs text-ink-3 max-w-[52%] leading-snug">{hint}</span>
        )}
      </div>
      <div>{children}</div>
    </div>
  )
}

export { Field }
