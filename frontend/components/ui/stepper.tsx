import * as React from "react"

import { cn } from "@/lib/utils"

interface StepperProps extends React.ComponentProps<"ol"> {
  steps: string[]
  active?: number
}

function Stepper({ className, steps, active = 0, ...props }: StepperProps) {
  return (
    <ol
      className={cn(
        "flex items-center gap-0 list-none m-0 p-0 font-mono text-[11.5px] tracking-wide",
        className
      )}
      {...props}
    >
      {steps.map((label, i) => {
        const done = i < active
        const here = i === active
        return (
          <li key={label} className="flex items-center">
            <span
              className={cn(
                "inline-flex items-center justify-center size-[22px] mr-2 rounded text-[11px]",
                done ? "bg-ink text-paper border border-ink" :
                here ? "bg-paper text-ink border border-ink" :
                       "bg-transparent text-ink border border-rule"
              )}
            >
              {done ? "✓" : (i + 1)}
            </span>
            <span className={cn("uppercase", done || here ? "text-ink" : "text-ink-3")}>
              {label}
            </span>
            {i < steps.length - 1 && (
              <span
                className={cn(
                  "h-px w-8 mx-3.5",
                  done ? "bg-ink" : "bg-rule"
                )}
              />
            )}
          </li>
        )
      })}
    </ol>
  )
}

export { Stepper }
