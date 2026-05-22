import * as React from "react"

import { cn } from "@/lib/utils"
import { Input } from "@/components/ui/input"

interface SearchInputProps extends React.ComponentProps<"input"> {
  keycap?: string | false
  iconSize?: number
}

const SearchInput = React.forwardRef<HTMLInputElement, SearchInputProps>(
  ({ className, keycap = "⌘K", iconSize = 15, ...props }, ref) => {
    return (
      <div className={cn("relative flex items-center", className)}>
        <svg
          width={iconSize}
          height={iconSize}
          viewBox="0 0 24 24"
          className="absolute left-3 text-ink-3 pointer-events-none"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.4"
        >
          <circle cx="11" cy="11" r="7" />
          <line x1="16" y1="16" x2="21" y2="21" />
        </svg>
        <Input ref={ref} className={cn("pl-9", keycap && "pr-12", "w-full")} {...props} />
        {keycap && (
          <span className="absolute right-2.5 font-mono text-[10.5px] text-ink-4 border border-rule rounded px-1.5 py-px tracking-wider pointer-events-none">
            {keycap}
          </span>
        )}
      </div>
    )
  }
)
SearchInput.displayName = "SearchInput"

export { SearchInput }
