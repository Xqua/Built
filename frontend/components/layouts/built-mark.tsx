import * as React from "react"
import Link from "next/link"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const builtMarkVariants = cva("inline-flex items-baseline gap-2 text-ink", {
  variants: {
    size: {
      sm: "[&_svg]:size-4 [&_span]:text-base",
      md: "[&_svg]:size-[22px] [&_span]:text-[22px]",
      lg: "[&_svg]:size-7 [&_span]:text-3xl",
    },
  },
  defaultVariants: { size: "md" },
})

interface BuiltMarkProps extends React.ComponentProps<"span"> {
  size?: "sm" | "md" | "lg"
  asLink?: boolean
  href?: string
}

function BuiltMark({ className, size, asLink, href = "/", ...props }: BuiltMarkProps) {
  const inner = (
    <>
      <svg viewBox="0 0 22 22" aria-hidden="true" className="shrink-0">
        <rect x="2" y="2" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.2" />
        <line x1="2" y1="11" x2="20" y2="11" stroke="currentColor" strokeWidth="1.2" />
        <line x1="11" y1="2" x2="11" y2="20" stroke="currentColor" strokeWidth="1.2" />
        <circle cx="11" cy="11" r="2.4" fill="currentColor" />
      </svg>
      <span className="font-serif font-medium tracking-tight">Built</span>
    </>
  )

  if (asLink) {
    return (
      <Link href={href} className={cn(builtMarkVariants({ size }), className)}>
        {inner}
      </Link>
    )
  }

  return (
    <span className={cn(builtMarkVariants({ size }), className)} {...props}>
      {inner}
    </span>
  )
}

export { BuiltMark }
