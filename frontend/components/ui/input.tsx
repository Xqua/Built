import * as React from "react"

import { cn } from "@/lib/utils"

function Input({ className, type, ...props }: React.ComponentProps<"input">) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        "flex h-9 w-full rounded border border-rule bg-paper px-3 py-2 text-sm text-ink",
        "placeholder:text-ink-4",
        "focus-visible:outline-none focus-visible:border-steel focus-visible:ring-1 focus-visible:ring-steel",
        "disabled:cursor-not-allowed disabled:opacity-50",
        "file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-ink",
        className
      )}
      {...props}
    />
  )
}

export { Input }
