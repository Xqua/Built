// use client: ToggleRow renders Switch which uses useState
"use client"

import * as React from "react"

import { cn } from "@/lib/utils"
import { Eyebrow } from "@/components/ui/eyebrow"
import { Switch } from "@/components/ui/switch"

interface SettingSectionProps extends React.ComponentProps<"section"> {
  label: string
  hint?: string
}

function SettingSection({ className, label, hint, children, ...props }: SettingSectionProps) {
  return (
    <section className={cn("mb-8 pb-6 border-b border-rule-soft", className)} {...props}>
      <header className="flex justify-between items-baseline mb-3.5">
        <Eyebrow>{label}</Eyebrow>
        {hint && <span className="text-xs text-ink-3">{hint}</span>}
      </header>
      {children}
    </section>
  )
}

interface SettingRowProps extends React.ComponentProps<"div"> {
  label: string
  hint?: string
  inline?: boolean
}

function SettingRow({ className, label, hint, inline, children, ...props }: SettingRowProps) {
  if (inline) {
    return (
      <div
        className={cn("mb-5 grid grid-cols-[260px_1fr] gap-x-6 items-center", className)}
        {...props}
      >
        <label className="block">
          <span className="text-[13px] font-medium text-ink">{label}</span>
          {hint && (
            <div className="text-xs text-ink-3 mt-1 font-normal max-w-[460px]">{hint}</div>
          )}
        </label>
        <div>{children}</div>
      </div>
    )
  }

  return (
    <div className={cn("mb-5", className)} {...props}>
      <label className="block mb-2">
        <span className="text-[13px] font-medium text-ink">{label}</span>
        {hint && (
          <div className="text-xs text-ink-3 mt-1 font-normal max-w-[460px]">{hint}</div>
        )}
      </label>
      <div>{children}</div>
    </div>
  )
}

interface ToggleRowProps extends React.ComponentProps<"label"> {
  label: string
  description?: string
  checked?: boolean
  defaultChecked?: boolean
  onCheckedChange?: (checked: boolean) => void
}

function ToggleRow({
  className,
  label,
  description,
  checked,
  defaultChecked,
  onCheckedChange,
  ...props
}: ToggleRowProps) {
  return (
    <label
      className={cn(
        "grid grid-cols-[30px_1fr] gap-3 items-start py-3 border-t border-rule-soft cursor-pointer",
        className
      )}
      {...props}
    >
      <Switch
        checked={checked}
        defaultChecked={defaultChecked}
        onCheckedChange={onCheckedChange}
        className="mt-0.5"
      />
      <div>
        <div className="text-sm font-medium text-ink">{label}</div>
        {description && (
          <div className="text-[12.5px] text-ink-3 mt-1 leading-relaxed max-w-[620px]">
            {description}
          </div>
        )}
      </div>
    </label>
  )
}

export { SettingSection, SettingRow, ToggleRow }
