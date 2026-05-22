import * as React from "react"

import { cn } from "@/lib/utils"
import { FedGlyph } from "@/components/layouts/fed-glyph"
import { Eyebrow } from "@/components/ui/eyebrow"

type LineageRole = "ancestor" | "current" | "descendant"

const ROLE_LABEL: Record<LineageRole, string> = {
  ancestor:   "ancestor",
  current:    "you are here",
  descendant: "descendant",
}

interface CardModelLineageNodeProps extends React.ComponentProps<"div"> {
  role?: LineageRole
  title: string
  maker?: string
  label?: string
  remote?: boolean
}

function CardModelLineageNode({ className, role = "descendant", title, maker, label, remote, ...props }: CardModelLineageNodeProps) {
  return (
    <div
      className={cn(
        "w-[200px] p-2.5 rounded border",
        role === "current"
          ? "bg-paper border-ink shadow-[0_0_0_3px_hsl(var(--paper-2))]"
          : "bg-paper-2 border-rule",
        className
      )}
      {...props}
    >
      <div className="flex justify-between items-center mb-1">
        <Eyebrow className={role === "current" ? "text-ink" : undefined}>
          {ROLE_LABEL[role]}
        </Eyebrow>
        {remote && <FedGlyph size="sm" />}
      </div>
      <div className="font-serif text-[14px] font-medium leading-snug text-ink">{title}</div>
      <div className="flex justify-between items-baseline mt-2">
        <span className="font-mono text-[11px] text-ink-3">{maker}</span>
        {label && (
          <span className="font-mono text-[10.5px] text-ink-3">{label}</span>
        )}
      </div>
    </div>
  )
}

export { CardModelLineageNode }
