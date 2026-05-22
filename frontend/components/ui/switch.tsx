// use client: useState for controlled/uncontrolled toggle state
"use client"

import * as React from "react"

import { cn } from "@/lib/utils"

interface SwitchProps extends Omit<React.ComponentProps<"button">, "onChange"> {
  checked?: boolean
  defaultChecked?: boolean
  onCheckedChange?: (checked: boolean) => void
}

function Switch({
  className,
  checked,
  defaultChecked,
  onCheckedChange,
  disabled,
  ...props
}: SwitchProps) {
  const [internal, setInternal] = React.useState(defaultChecked ?? false)
  const isControlled = checked !== undefined
  const on = isControlled ? checked : internal

  function toggle() {
    if (disabled) return
    if (!isControlled) setInternal(!on)
    onCheckedChange?.(!on)
  }

  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      data-state={on ? "checked" : "unchecked"}
      disabled={disabled}
      onClick={toggle}
      className={cn(
        "inline-flex h-4 w-7 shrink-0 cursor-pointer items-center rounded-full border-0 p-px transition-colors",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        on ? "bg-ink" : "bg-rule",
        disabled && "cursor-not-allowed opacity-50",
        className
      )}
      {...props}
    >
      <span
        className={cn(
          "pointer-events-none block size-[14px] rounded-full bg-paper shadow transition-transform",
          on ? "translate-x-[12px]" : "translate-x-0"
        )}
      />
    </button>
  )
}

export { Switch }
