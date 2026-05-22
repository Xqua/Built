// use client: useState and createContext for radio group selection state
"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

interface RadioGroupContextValue {
  value: string | undefined
  setValue: (v: string) => void
}

const RadioGroupContext = React.createContext<RadioGroupContextValue | null>(null)

interface RadioGroupProps extends Omit<React.ComponentProps<"div">, "onChange"> {
  value?: string
  defaultValue?: string
  onValueChange?: (value: string) => void
}

function RadioGroup({ className, value, defaultValue, onValueChange, children, ...props }: RadioGroupProps) {
  const [internal, setInternal] = React.useState(defaultValue)
  const isControlled = value !== undefined
  const v = isControlled ? value : internal

  function setValue(next: string) {
    if (!isControlled) setInternal(next)
    onValueChange?.(next)
  }

  return (
    <RadioGroupContext.Provider value={{ value: v, setValue }}>
      <div role="radiogroup" className={cn("grid gap-2", className)} {...props}>
        {children}
      </div>
    </RadioGroupContext.Provider>
  )
}

interface RadioGroupItemProps extends Omit<React.ComponentProps<"button">, "value"> {
  value: string
}

function RadioGroupItem({ className, value, ...props }: RadioGroupItemProps) {
  const ctx = React.useContext(RadioGroupContext)
  const checked = ctx?.value === value

  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      data-state={checked ? "checked" : "unchecked"}
      onClick={() => ctx?.setValue(value)}
      className={cn(
        "relative size-[14px] shrink-0 rounded-full border-[1.5px] transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        checked ? "border-ink bg-paper" : "border-rule bg-transparent",
        className
      )}
      {...props}
    >
      {checked && <span className="absolute inset-[3px] rounded-full bg-ink" />}
    </button>
  )
}

interface RadioGroupCardProps extends Omit<React.ComponentProps<"button">, "value" | "title"> {
  value: string
  title?: string
  description?: string
}

function RadioGroupCard({ className, value, title, description, children, ...props }: RadioGroupCardProps) {
  const ctx = React.useContext(RadioGroupContext)
  const checked = ctx?.value === value

  return (
    <button
      type="button"
      role="radio"
      aria-checked={checked}
      data-state={checked ? "checked" : "unchecked"}
      onClick={() => ctx?.setValue(value)}
      className={cn(
        "text-left rounded border bg-paper p-3.5 transition-colors cursor-pointer",
        checked ? "border-ink shadow-[inset_0_0_0_1px_hsl(var(--ink))]" : "border-rule hover:border-ink-2",
        className
      )}
      {...props}
    >
      <div className="flex items-center gap-2.5">
        <span
          className={cn(
            "relative size-[14px] shrink-0 rounded-full border-[1.5px]",
            checked ? "border-ink bg-paper" : "border-rule"
          )}
        >
          {checked && <span className="absolute inset-[3px] rounded-full bg-ink" />}
        </span>
        <span className="text-[15px] font-medium text-ink">{title}</span>
      </div>
      {description && (
        <div className="mt-1 text-[12px] text-ink-3 leading-snug">{description}</div>
      )}
      {children}
    </button>
  )
}

export { RadioGroup, RadioGroupItem, RadioGroupCard }
