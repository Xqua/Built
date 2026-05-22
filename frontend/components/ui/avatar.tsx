import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const avatarVariants = cva(
  "relative inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full border border-rule bg-paper-2 text-ink font-serif select-none",
  {
    variants: {
      size: {
        xs: "size-5  text-[10px] font-sans font-semibold",
        sm: "size-6  text-[11px] font-sans font-semibold",
        md: "size-9  text-base",
        lg: "size-14 text-2xl",
        xl: "size-[84px] text-4xl",
      },
    },
    defaultVariants: { size: "md" },
  }
)

function Avatar({
  className,
  size = "md",
  ...props
}: React.ComponentProps<"span"> & VariantProps<typeof avatarVariants>) {
  return (
    <span
      data-slot="avatar"
      className={cn(avatarVariants({ size }), className)}
      {...props}
    />
  )
}

function AvatarImage({ className, alt = "", ...props }: React.ComponentProps<"img">) {
  return (
    <img
      data-slot="avatar-image"
      alt={alt}
      className={cn("absolute inset-0 h-full w-full object-cover", className)}
      {...props}
    />
  )
}

function AvatarFallback({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="avatar-fallback"
      className={cn("relative", className)}
      {...props}
    />
  )
}

export { Avatar, AvatarImage, AvatarFallback, avatarVariants }
