import * as React from "react"

import { cn } from "@/lib/utils"

interface PhotoCellProps extends React.ComponentProps<"div"> {
  surface?: string
  caption?: string
  hero?: boolean
  onRemove?: () => void
}

function PhotoCell({ className, surface, caption, hero, onRemove, ...props }: PhotoCellProps) {
  return (
    <div
      className={cn(
        "relative aspect-square overflow-hidden rounded border border-rule",
        surface,
        className
      )}
      {...props}
    >
      {hero && (
        <span className="absolute top-2 left-2 bg-ink/80 text-paper px-1.5 py-0.5 rounded font-mono text-[9.5px] uppercase tracking-wide">
          hero
        </span>
      )}
      <button
        type="button"
        aria-label="Remove"
        onClick={onRemove}
        className="absolute top-2 right-2 size-6 rounded-full bg-ink/70 text-paper border-0 cursor-pointer p-0 text-sm"
      >
        ×
      </button>
      {caption && (
        <div className="absolute inset-x-1.5 bottom-1.5 flex justify-between items-end font-mono text-[10px] text-paper [text-shadow:0_1px_4px_rgba(0,0,0,0.5)]">
          <span>{caption}</span>
        </div>
      )}
    </div>
  )
}

type AddIcon = "camera" | "library" | "plus"

interface PhotoAddCellProps extends React.ComponentProps<"button"> {
  icon?: AddIcon
  label?: string
  empty?: boolean
}

function PhotoAddCell({ className, icon = "plus", label, empty, ...props }: PhotoAddCellProps) {
  return (
    <button
      type="button"
      className={cn(
        "aspect-square bg-paper-2 border border-dashed border-rule rounded",
        "flex flex-col items-center justify-center gap-1.5 text-ink-3 cursor-pointer p-1",
        className
      )}
      {...props}
    >
      {!empty && (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4">
          {icon === "camera"  && <><rect x="3" y="6" width="18" height="14" /><circle cx="12" cy="13" r="3.5" /><path d="M8 6l2-3h4l2 3" /></>}
          {icon === "library" && <><rect x="3" y="3" width="18" height="14" /><circle cx="9" cy="10" r="2" /><path d="M3 14l4-4 4 4 4-5 6 6" /></>}
          {icon === "plus"    && <path d="M12 5v14M5 12h14" />}
        </svg>
      )}
      {label && (
        <span className="font-mono text-[9.5px] uppercase tracking-wide">{label}</span>
      )}
    </button>
  )
}

export { PhotoCell, PhotoAddCell }
