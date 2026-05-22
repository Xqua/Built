import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded border font-mono font-medium tracking-wide whitespace-nowrap",
  {
    variants: {
      variant: {
        default:    "bg-paper text-ink border-rule",
        secondary:  "bg-paper-2 text-ink border-rule-soft",
        outline:    "bg-transparent text-ink-3 border-rule",
        steel:      "bg-steel-tint text-steel border-transparent",
        oxide:      "bg-oxide-tint text-oxide border-transparent",
        federation: "bg-federation-tint text-federation border-transparent",
        destructive: "bg-oxide-tint text-oxide border-transparent",
      },
      size: {
        default: "h-[22px] px-2 text-[11px]",
        sm:      "h-[18px] px-1.5 text-[9.5px]",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  }
)

function Badge({
  className,
  variant = "default",
  size = "default",
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return (
    <span
      data-slot="badge"
      className={cn(badgeVariants({ variant, size }), className)}
      {...props}
    />
  )
}

export { Badge, badgeVariants }
