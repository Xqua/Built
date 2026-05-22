import * as React from "react"

import { cn } from "@/lib/utils"
import { Badge } from "@/components/ui/badge"

type TrustLevel = "trusted" | "standard" | "limited" | "suspended"

const TRUST_COLOR: Record<TrustLevel, string> = {
  trusted:   "var(--steel)",
  standard:  "var(--federation)",
  limited:   "var(--oxide)",
  suspended: "var(--ink-3)",
}

interface CardSettingsInstanceRowProps extends React.ComponentProps<"tr"> {
  host: string
  soft?: string
  makers?: number | string
  cached?: string
  sync?: string
  trust?: TrustLevel
  mastodon?: boolean
  reason?: string
}

function CardSettingsInstanceRow({ className, host, soft, makers, cached, sync, trust = "standard", mastodon, reason, ...props }: CardSettingsInstanceRowProps) {
  const tColor = `hsl(${TRUST_COLOR[trust]})`

  return (
    <tr
      className={cn(
        "border-b border-rule-soft",
        trust === "suspended" ? "text-ink-3" : "text-ink-2",
        className
      )}
      {...props}
    >
      <td className="pr-3.5 py-3">
        <div className="flex items-center gap-2">
          <span className="size-1.5 rounded-full" style={{ background: tColor }} />
          <span className="font-mono text-[13px] text-ink">{host}</span>
          {mastodon && <Badge size="sm" variant="federation">Mastodon</Badge>}
        </div>
        {reason && (
          <div className="font-mono text-[10.5px] text-oxide mt-0.5">{reason}</div>
        )}
      </td>
      <td className="pr-3.5 py-3 font-mono">{soft}</td>
      <td className="pr-3.5 py-3 text-right font-mono tabular-nums">
        {typeof makers === "number" ? makers.toLocaleString() : makers}
      </td>
      <td className="pr-3.5 py-3 text-right font-mono tabular-nums">{cached}</td>
      <td className="pr-3.5 py-3 font-mono">{sync}</td>
      <td className="pr-3.5 py-3">
        <span
          className="font-mono text-[11px] px-1.5 py-0.5 border rounded uppercase tracking-wide"
          style={{ color: tColor, borderColor: tColor, background: `color-mix(in oklab, ${tColor} 14%, transparent)` }}
        >
          {trust}
        </span>
      </td>
      <td className="py-3 text-right">
        <button className="bg-transparent border-0 text-ink-3 hover:text-ink cursor-pointer px-2 py-1 text-xs">···</button>
      </td>
    </tr>
  )
}

type LogType = "incoming" | "outgoing" | "warn" | "block"

const ACT_LOG_GLYPH: Record<LogType, string> = {
  incoming: "↘",
  outgoing: "↗",
  warn:     "!",
  block:    "×",
}

const ACT_LOG_COLOR: Record<LogType, string> = {
  incoming: "var(--steel)",
  outgoing: "var(--ink-3)",
  warn:     "var(--oxide)",
  block:    "var(--ink-4)",
}

interface ActivityLogRowProps extends React.ComponentProps<"div"> {
  when: string
  host: string
  type: LogType
  verb: string
  detail: string
  last?: boolean
}

function ActivityLogRow({ className, when, host, type, verb, detail, last, ...props }: ActivityLogRowProps) {
  const color = `hsl(${ACT_LOG_COLOR[type] ?? ACT_LOG_COLOR.outgoing})`

  return (
    <div
      className={cn(
        "grid grid-cols-[100px_22px_180px_1fr] gap-3.5 py-2.5 items-center",
        !last && "border-b border-rule-soft",
        className
      )}
      {...props}
    >
      <span className="font-mono tabular-nums text-xs text-ink-3">{when}</span>
      <span className="font-mono text-sm text-center" style={{ color }}>
        {ACT_LOG_GLYPH[type]}
      </span>
      <span className="font-mono text-[12.5px] text-ink">{host}</span>
      <span className="text-[13px] text-ink-2">
        <span className="font-mono" style={{ color }}>{verb}</span>
        <span className="text-ink-4 px-2">·</span>
        {detail}
      </span>
    </div>
  )
}

interface LegendDotProps extends React.ComponentProps<"span"> {
  color: string
  label: string
}

function LegendDot({ className, color, label, ...props }: LegendDotProps) {
  return (
    <span className={cn("inline-flex items-center gap-1.5", className)} {...props}>
      <span className="size-2 rounded-full" style={{ background: color }} />
      <span className="font-mono text-[11.5px]">{label}</span>
    </span>
  )
}

export { CardSettingsInstanceRow, ActivityLogRow, LegendDot }
