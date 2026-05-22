import * as React from "react"

import { cn } from "@/lib/utils"
import { Card } from "@/components/ui/card"
import { Button } from "@/components/ui/button"

interface CardSettingsExportTileProps extends React.ComponentProps<"div"> {
  title: string
  subtitle?: string
  includes?: string[]
  size?: string
  cta?: string
  primary?: boolean
  hero?: boolean
}

function CardSettingsExportTile({ className, title, subtitle, includes, size, cta, primary, hero, ...props }: CardSettingsExportTileProps) {
  return (
    <Card
      ticks={hero}
      className={cn(
        "flex flex-col p-[18px]",
        primary ? "bg-paper-2 border-ink" : "bg-paper border-rule",
        className
      )}
      {...props}
    >
      <div className="text-sub tracking-tight">{title}</div>
      {subtitle && (
        <p className="text-[13px] text-ink-2 leading-relaxed mt-1.5 mb-3 text-pretty">{subtitle}</p>
      )}
      {includes && (
        <ul className="list-none p-0 m-0 flex flex-col gap-1 font-mono text-[11.5px] text-ink-2 mb-3">
          {includes.map((item) => (
            <li key={item} className="flex items-center gap-2">
              <span className="size-1 bg-ink-3 rounded-full" />
              {item}
            </li>
          ))}
        </ul>
      )}
      {size && (
        <div className="font-mono text-[11px] text-ink-3 mt-auto pt-2.5 border-t border-rule-soft mb-3">
          {size}
        </div>
      )}
      {cta && (
        <Button size="sm" variant={primary ? "default" : "secondary"} className="justify-center">
          {cta}
        </Button>
      )}
    </Card>
  )
}

const EXPORT_STATUS_COLOR: Record<string, string> = {
  ready:      "hsl(var(--steel))",
  downloaded: "hsl(var(--ink-3))",
  expired:    "hsl(var(--ink-4))",
}

interface CardSettingsExportHistoryProps extends React.ComponentProps<"div"> {
  when: string
  kind: string
  size: string
  status: "ready" | "downloaded" | "expired"
  expires?: string
  last?: boolean
  actions?: React.ReactNode
}

function CardSettingsExportHistory({ className, when, kind, size, status, expires, last, actions, ...props }: CardSettingsExportHistoryProps) {
  const color = EXPORT_STATUS_COLOR[status] ?? EXPORT_STATUS_COLOR.expired

  return (
    <div
      className={cn(
        "grid grid-cols-[200px_1fr_120px_100px_120px_auto] gap-3.5 py-3 items-center",
        !last && "border-b border-rule-soft",
        className
      )}
      {...props}
    >
      <span className="font-mono text-xs text-ink-3">{when}</span>
      <span className="text-[13.5px] text-ink">{kind}</span>
      <span className="font-mono tabular-nums text-[12.5px] text-ink-2">{size}</span>
      <span className="font-mono text-[11px] uppercase tracking-wide" style={{ color }}>
        {status}
      </span>
      <span className="font-mono text-[11.5px] text-ink-3">{expires}</span>
      <div className="flex gap-1.5">
        {actions ?? (
          <>
            {status === "ready"      && <Button size="sm">Download</Button>}
            {status === "downloaded" && <Button size="sm" variant="ghost">Re-generate</Button>}
            {status === "expired"    && <Button size="sm" variant="ghost" disabled className="opacity-40">Expired</Button>}
          </>
        )}
      </div>
    </div>
  )
}

export { CardSettingsExportTile, CardSettingsExportHistory }
