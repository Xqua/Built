import * as React from "react"

import { cn } from "@/lib/utils"
import { Eyebrow } from "@/components/ui/eyebrow"

interface PageHeaderProps extends Omit<React.ComponentProps<"header">, "title"> {
  eyebrow?: string
  title: React.ReactNode
  blurb?: string
  right?: React.ReactNode
  withRule?: boolean
}

function PageHeader({ className, eyebrow, title, blurb, right, withRule, ...props }: PageHeaderProps) {
  return (
    <header
      className={cn(
        "flex justify-between items-end",
        withRule && "pb-5 border-b border-rule",
        className
      )}
      {...props}
    >
      <div>
        {eyebrow && <Eyebrow className="block mb-1.5">{eyebrow}</Eyebrow>}
        <h1 className="text-hero m-0">
          {title}
        </h1>
        {blurb && (
          <p className="text-[15px] text-ink-2 leading-relaxed mt-2.5 mb-0 max-w-[720px] text-pretty">
            {blurb}
          </p>
        )}
      </div>
      {right && <div>{right}</div>}
    </header>
  )
}

type HeroSize = "md" | "lg" | "xl"

interface HeroMastheadProps extends Omit<React.ComponentProps<"header">, "title"> {
  eyebrow?: string
  title: React.ReactNode
  lede?: string
  actions?: React.ReactNode
  size?: HeroSize
}

function HeroMasthead({ className, eyebrow, title, lede, actions, size = "lg", ...props }: HeroMastheadProps) {
  const titleSize =
    size === "xl" ? "text-display" :
    size === "md" ? "text-hero" :
    "text-[64px] font-serif font-normal leading-none tracking-[-0.025em]"

  return (
    <header className={className} {...props}>
      {eyebrow && <Eyebrow className="block mb-4">{eyebrow}</Eyebrow>}
      <h1 className={cn("m-0", titleSize)}>
        {title}
      </h1>
      {lede && (
        <p className="text-[17px] text-ink-2 leading-relaxed mt-6 max-w-[640px] mb-0 text-pretty">
          {lede}
        </p>
      )}
      {actions && (
        <div className="mt-8 flex flex-wrap items-center gap-2.5">{actions}</div>
      )}
    </header>
  )
}

export { PageHeader, HeroMasthead }
