import * as React from "react"

import { cn } from "@/lib/utils"
import { Avatar } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { FedGlyph } from "@/components/layouts/fed-glyph"
import { copy } from "@/lib/copy"

interface CardActorSuggestionProps extends React.ComponentProps<"div"> {
  name?: string
  handle?: string
  remote?: boolean
  bio?: string
  stats?: string
  tags?: string[]
  picked?: boolean
  compact?: boolean
  last?: boolean
}

function CardActorSuggestion({
  className,
  name,
  handle,
  remote,
  bio,
  stats,
  tags,
  picked,
  compact,
  last,
  ...props
}: CardActorSuggestionProps) {
  if (compact) {
    return (
      <div
        className={cn(
          "flex items-center gap-2.5 px-3.5 py-2.5",
          !last && "border-b border-rule-soft",
          className
        )}
        {...props}
      >
        <Avatar size="sm" className="size-[30px] text-xs shrink-0">{name?.[0]}</Avatar>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[13px] font-semibold text-ink truncate">{name}</span>
            {remote && <FedGlyph size="sm" />}
          </div>
          <div className="font-mono text-[11px] text-ink-3 truncate">{handle}</div>
          {bio && <div className="text-xs text-ink-3 truncate">{bio}</div>}
        </div>
        <Button variant={picked ? "default" : "secondary"} size="sm" className="px-2.5 text-xs h-7">
          {picked ? copy.actors.following : copy.actors.follow}
        </Button>
      </div>
    )
  }

  return (
    <article
      className={cn(
        "flex flex-col p-3.5 rounded border bg-paper",
        picked ? "bg-paper-2 border-ink" : "border-rule",
        className
      )}
      {...props}
    >
      <div className="flex items-start gap-2.5 mb-2.5">
        <Avatar className="size-9 text-base">{name?.[0]}</Avatar>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-sm font-semibold text-ink truncate">{name}</span>
            {remote && <FedGlyph size="sm" />}
          </div>
          <div className="font-mono text-[11px] text-ink-3 truncate">{handle}</div>
        </div>
        <Button variant={picked ? "default" : "secondary"} size="sm" className="px-2.5 h-[26px]">
          {picked ? copy.actors.following : copy.actors.follow}
        </Button>
      </div>
      {bio && (
        <p className="m-0 text-[13px] text-ink-2 leading-relaxed mb-2.5 text-pretty">{bio}</p>
      )}
      {tags && tags.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-2.5">
          {tags.map((t) => (
            <span key={t} className="font-mono text-[10.5px] px-1.5 py-0.5 bg-paper text-ink-2 border border-rule-soft rounded">
              #{t}
            </span>
          ))}
        </div>
      )}
      {stats && (
        <div className="font-mono text-[11px] text-ink-3 mt-auto pt-2.5 border-t border-rule-soft">
          {stats}
        </div>
      )}
    </article>
  )
}

export { CardActorSuggestion }
