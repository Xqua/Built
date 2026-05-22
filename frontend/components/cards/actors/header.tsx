import * as React from "react"

import { cn } from "@/lib/utils"
import { Avatar } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { Stat, StatGrid } from "@/components/ui/stat"

interface StatItem {
  value: React.ReactNode
  label: string
}

interface CardActorHeaderProps extends React.ComponentProps<"section"> {
  name?: string
  handle?: string
  remote?: boolean
  location?: string
  joined?: string
  bio?: string
  links?: React.ReactNode
  actions?: React.ReactNode
  stats?: StatItem[]
}

function CardActorHeader({
  className,
  name,
  handle,
  remote,
  location,
  joined,
  bio,
  links,
  actions,
  stats,
  ...props
}: CardActorHeaderProps) {
  return (
    <section className={className} {...props}>
      <div className="grid grid-cols-[auto_1fr_auto] gap-9 items-start">
        <Avatar size="xl" className="size-[124px] text-[54px]">{name?.[0]}</Avatar>
        <div>
          <h1 className="text-hero m-0">
            {name}
          </h1>
          <div className="flex items-center gap-3 mt-2 flex-wrap">
            <span className="font-mono text-sm text-ink-2">{handle}</span>
            <Badge variant="outline">{remote ? "remote" : "local"}</Badge>
            {location && (
              <>
                <span className="text-ink-4">·</span>
                <span className="text-[13.5px] text-ink-3">{location}</span>
              </>
            )}
            {joined && (
              <>
                <span className="text-ink-4">·</span>
                <span className="text-[13.5px] text-ink-3">joined {joined}</span>
              </>
            )}
          </div>
          {bio && (
            <p className="text-[16px] leading-relaxed text-ink-2 mt-5 mb-0 max-w-[620px] text-pretty">
              {bio}
            </p>
          )}
          {links && (
            <div className="flex flex-wrap gap-4 mt-4 text-[13px] text-ink-2">
              {links}
            </div>
          )}
        </div>
        {actions && (
          <div className="flex flex-col gap-2.5 items-end">{actions}</div>
        )}
      </div>

      {stats && stats.length > 0 && (
        <div className="mt-9 py-5 border-t border-b border-rule">
          <StatGrid cols={Math.min(stats.length, 6) as 3 | 4 | 5 | 6}>
            {stats.map((s, i) => (
              <Stat key={i} size="md" value={s.value} label={s.label} />
            ))}
          </StatGrid>
        </div>
      )}
    </section>
  )
}

export { CardActorHeader }
