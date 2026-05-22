import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const fedGlyphVariants = cva("inline-block shrink-0", {
  variants: {
    size: {
      sm: "size-[11px]",
      md: "size-[14px]",
      lg: "size-[18px]",
    },
    tone: {
      default: "text-federation",
      muted:   "text-ink-4",
    },
  },
  defaultVariants: { size: "md", tone: "default" },
})

function FedGlyph({
  className,
  size,
  tone,
  ...props
}: React.ComponentProps<"svg"> & VariantProps<typeof fedGlyphVariants>) {
  return (
    <svg
      viewBox="0 0 14 14"
      aria-label="connected"
      className={cn(fedGlyphVariants({ size, tone }), className)}
      {...props}
    >
      <circle cx="3"  cy="7" r="1.4" fill="currentColor" />
      <circle cx="11" cy="7" r="1.4" fill="currentColor" />
      <circle cx="7"  cy="3" r="1.4" fill="currentColor" />
      <circle cx="7"  cy="11" r="1.4" fill="currentColor" />
      <path d="M3,7 L7,3 L11,7 L7,11 Z" stroke="currentColor" strokeWidth="0.6" fill="none" />
    </svg>
  )
}

export { FedGlyph, fedGlyphVariants }
