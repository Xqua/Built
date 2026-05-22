import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const separatorVariants = cva("shrink-0", {
  variants: {
    orientation: {
      horizontal: "h-px w-full",
      vertical:   "h-full w-px",
    },
    variant: {
      default: "bg-rule",
      soft:    "bg-rule-soft",
      tick:    "relative bg-rule",
    },
  },
  defaultVariants: { orientation: "horizontal", variant: "default" },
})

function Separator({
  className,
  orientation = "horizontal",
  variant = "default",
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof separatorVariants>) {
  return (
    <div
      data-slot="separator"
      role="separator"
      aria-orientation={orientation ?? undefined}
      className={cn(separatorVariants({ orientation, variant }), className)}
      {...props}
    >
      {variant === "tick" && (
        <>
          <span className="absolute left-0 -top-[3px] h-[7px] w-px bg-rule" />
          <span className="absolute right-0 -top-[3px] h-[7px] w-px bg-rule" />
        </>
      )}
    </div>
  )
}

export { Separator, separatorVariants }
