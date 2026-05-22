import * as React from "react"

import { cn } from "@/lib/utils"

function Card({
  className,
  ticks,
  ...props
}: React.ComponentProps<"div"> & { ticks?: boolean }) {
  return (
    <div
      data-slot="card"
      className={cn(
        "relative rounded border border-rule bg-paper text-ink",
        ticks && [
          "before:absolute before:left-[-1px] before:top-[-1px] before:h-2 before:w-2",
          "before:border before:border-r-0 before:border-b-0 before:border-ink-3",
          "after:absolute after:bottom-[-1px] after:left-[-1px] after:h-2 after:w-2",
          "after:border after:border-r-0 after:border-t-0 after:border-ink-3",
        ],
        className
      )}
      {...props}
    />
  )
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn("flex flex-col space-y-1 px-4 py-3 border-b border-rule-soft", className)}
      {...props}
    />
  )
}

function CardTitle({ className, ...props }: React.ComponentProps<"h3">) {
  return (
    <h3
      data-slot="card-title"
      className={cn("font-serif text-[17px] font-medium leading-tight tracking-tight text-ink", className)}
      {...props}
    />
  )
}

function CardDescription({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="card-description"
      className={cn("text-[12.5px] text-ink-3 leading-relaxed", className)}
      {...props}
    />
  )
}

function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={cn("col-start-2 row-span-2 row-start-1 self-start justify-self-end", className)}
      {...props}
    />
  )
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-content"
      className={cn("p-4", className)}
      {...props}
    />
  )
}

function CardFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-footer"
      className={cn("flex items-center px-4 py-3 border-t border-rule-soft", className)}
      {...props}
    />
  )
}

export { Card, CardHeader, CardFooter, CardTitle, CardAction, CardDescription, CardContent }
