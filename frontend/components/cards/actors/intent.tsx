import * as React from "react"

import { cn } from "@/lib/utils"

type IntentIconKind = "design" | "build" | "watch" | "custom"

const INTENT_ICONS: Record<IntentIconKind, React.ReactNode> = {
  design: <path d="M3 6l4-3 4 3M3 6v14h8V6M3 6h8M15 9h6M15 14h6M15 19h6" />,
  build:  <path d="M12 3v14M5 12l7 7 7-7M5 21h14" />,
  watch:  <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></>,
  custom: <><circle cx="12" cy="12" r="9" /><path d="M9 10a3 3 0 0 1 6 0c0 2-3 2-3 4M12 17h.01" /></>,
}

interface CardActorIntentProps extends React.ComponentProps<"button"> {
  icon?: IntentIconKind
  iconNode?: React.ReactNode
  title: string
  description?: string
  selected?: boolean
}

function CardActorIntent({ className, icon = "custom", iconNode, title, description, selected, ...props }: CardActorIntentProps) {
  return (
    <button
      type="button"
      className={cn(
        "flex gap-3.5 items-start p-[18px] text-left cursor-pointer rounded bg-paper border transition-colors",
        selected
          ? "border-ink shadow-[inset_0_0_0_1px_hsl(var(--ink))]"
          : "border-rule hover:border-ink-2",
        className
      )}
      {...props}
    >
      <span className="size-9 shrink-0 rounded bg-paper-2 border border-rule-soft inline-flex items-center justify-center text-ink-2">
        {iconNode ?? (
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4">
            {INTENT_ICONS[icon]}
          </svg>
        )}
      </span>
      <span className="flex-1">
        <span className="flex items-center gap-2.5">
          <span className="font-serif text-[18px] font-medium text-ink">{title}</span>
          <span
            className={cn(
              "ml-auto inline-flex items-center justify-center size-4 rounded-full border-[1.6px]",
              selected ? "border-ink bg-paper" : "border-rule"
            )}
          >
            {selected && <span className="size-2 rounded-full bg-ink" />}
          </span>
        </span>
        {description && (
          <span className="block text-[13px] text-ink-2 leading-relaxed mt-1">{description}</span>
        )}
      </span>
    </button>
  )
}

export { CardActorIntent }
