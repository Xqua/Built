// use client: useState and createContext for toggle group selection state
"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

interface ToggleGroupContextValue {
  value: string | undefined
  setValue: (v: string | undefined) => void
  type: "single" | "multiple"
}

const ToggleGroupContext = React.createContext<ToggleGroupContextValue | null>(null)

interface ToggleGroupProps extends Omit<React.ComponentProps<"div">, "onChange"> {
  type?: "single" | "multiple"
  value?: string
  defaultValue?: string
  onValueChange?: (value: string | undefined) => void
}

function ToggleGroup({ className, type = "single", value, defaultValue, onValueChange, children, ...props }: ToggleGroupProps) {
  const [internal, setInternal] = React.useState(defaultValue)
  const isControlled = value !== undefined
  const v = isControlled ? value : internal

  function setValue(next: string | undefined) {
    if (!isControlled) setInternal(next)
    onValueChange?.(next)
  }

  return (
    <ToggleGroupContext.Provider value={{ value: v, setValue, type }}>
      <div
        role={type === "single" ? "radiogroup" : "group"}
        className={cn("inline-flex items-stretch rounded border border-rule overflow-hidden", className)}
        {...props}
      >
        {children}
      </div>
    </ToggleGroupContext.Provider>
  )
}

interface ToggleGroupItemProps extends Omit<React.ComponentProps<"button">, "value"> {
  value: string
}

function ToggleGroupItem({ className, value, children, ...props }: ToggleGroupItemProps) {
  const ctx = React.useContext(ToggleGroupContext)
  const active = ctx?.value === value

  return (
    <button
      type="button"
      role={ctx?.type === "single" ? "radio" : "button"}
      aria-checked={ctx?.type === "single" ? active : undefined}
      aria-pressed={ctx?.type !== "single" ? active : undefined}
      data-state={active ? "on" : "off"}
      onClick={() => {
        if (!ctx) return
        if (active && ctx.type !== "single") ctx.setValue(undefined)
        else ctx.setValue(value)
      }}
      className={cn(
        "h-9 px-3.5 text-sm font-sans border-r border-rule last:border-r-0 transition-colors",
        active ? "bg-ink text-paper" : "bg-paper text-ink-2 hover:bg-paper-2",
        className
      )}
      {...props}
    >
      {children}
    </button>
  )
}

export { ToggleGroup, ToggleGroupItem }
