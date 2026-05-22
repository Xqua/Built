import * as React from "react"

import { cn } from "@/lib/utils"
import { Avatar } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import { FedGlyph } from "@/components/layouts/fed-glyph"
import { ActivityIcon } from "@/components/cards/activity/activity-row"

interface CardActivityNotificationProps extends React.ComponentProps<"article"> {
  unread?: boolean
  kind: string
  avatar?: string
  handle?: string
  remote?: boolean
  verb?: string
  target?: string
  payload?: React.ReactNode
  when?: string
  cta?: string
  extra?: React.ReactNode
  muted?: boolean
  last?: boolean
}

function CardActivityNotification({
  className,
  unread,
  kind,
  avatar,
  handle,
  remote,
  verb,
  target,
  payload,
  when,
  cta,
  extra,
  muted,
  last,
  ...props
}: CardActivityNotificationProps) {
  return (
    <article
      className={cn(
        "relative flex gap-3.5 items-start py-4 px-4",
        unread && "bg-paper-2",
        !last && "border-b border-rule-soft",
        muted && "opacity-70",
        className
      )}
      {...props}
    >
      {unread && (
        <span className="absolute left-0 top-[18px] bottom-[18px] w-[3px] bg-oxide" />
      )}
      <ActivityIcon kind={kind} />
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap mb-1">
          {avatar && avatar !== "—" && (
            <Avatar size="xs" className="size-[22px] text-[10px]">{avatar}</Avatar>
          )}
          <span className="text-sm text-ink">
            {handle && <><strong className="font-semibold">{handle}</strong> </>}
            <span className="text-ink-2">{verb}</span>
            {target && (
              <> <span className="font-semibold text-ink">{target}</span></>
            )}
          </span>
          {remote && <FedGlyph size="sm" />}
          {when && (
            <span className="font-mono text-[11px] text-ink-3 ml-auto">{when}</span>
          )}
        </div>
        {payload && (
          <p className={cn("m-0 text-[13.5px] leading-relaxed max-w-[720px]", muted ? "text-ink-3" : "text-ink-2")}>
            {payload}
          </p>
        )}
        {extra && <div className="mt-2.5">{extra}</div>}
      </div>
      <div className="flex gap-1.5 items-center">
        {cta && <Button variant="secondary" size="sm" className="px-2.5">{cta}</Button>}
        <button
          type="button"
          aria-label="More options"
          className="bg-transparent border-0 py-1 px-2 text-ink-3 hover:text-ink cursor-pointer font-mono text-[11px]"
        >
          ···
        </button>
      </div>
    </article>
  )
}

interface CardActivityNotificationGroupProps extends React.ComponentProps<"article"> {
  count: number
  verb: string
  target: string
  when?: string
  avatars?: string[]
  handles?: string[]
  remoteMask?: boolean[]
  previews?: string[]
  captions?: string[]
  unread?: boolean
  secondary?: boolean
}

function CardActivityNotificationGroup({
  className,
  count,
  verb,
  target,
  when,
  avatars = [],
  handles = [],
  remoteMask = [],
  previews,
  unread,
  secondary,
  ...props
}: CardActivityNotificationGroupProps) {
  return (
    <article
      className={cn(
        "relative flex gap-4 items-start p-4 mb-3 rounded border",
        unread ? "bg-paper-2 border-rule" : "bg-paper border-rule-soft",
        className
      )}
      {...props}
    >
      {unread && (
        <span className="absolute left-0 top-[18px] bottom-[18px] w-[3px] bg-oxide" />
      )}
      <div className="flex items-center gap-3.5 shrink-0">
        <span className="font-serif tabular-nums text-[36px] font-medium text-ink leading-none tracking-tight">
          {count}
        </span>
        <div className="flex items-center">
          {avatars.map((a, i) => (
            <Avatar
              key={i}
              size="sm"
              className={cn("size-[30px] text-xs border-[1.5px] border-paper", i > 0 && "-ml-2")}
              style={{ zIndex: 3 - i }}
            >
              {a}
            </Avatar>
          ))}
        </div>
      </div>

      <div className="flex-1 min-w-0">
        <div className="text-[14.5px] text-ink leading-relaxed">
          <strong className="font-semibold">{handles[0]}</strong>
          {handles.length > 1 && (
            <>
              , <strong className="font-semibold">{handles[1]}</strong>
              {handles.length > 2 && <>, and <strong className="font-semibold">{handles[2]}</strong></>}
            </>
          )}
          <span className="text-ink-2"> {verb} </span>
          <span className="font-semibold text-ink">{target}</span>
        </div>
        {when && (
          <div className="font-mono text-[11.5px] text-ink-3 mt-1">{when}</div>
        )}
        {previews && (
          <div className="flex gap-2 mt-3">
            {previews.map((cls, i) => (
              <div key={i} className="w-[120px] shrink-0">
                <div className={cn("aspect-square border border-rule rounded", cls)} />
                <div className="font-mono text-[10.5px] text-ink-3 mt-1.5 flex items-center gap-1">
                  {handles[i]}
                  {remoteMask[i] && <FedGlyph size="sm" />}
                </div>
              </div>
            ))}
          </div>
        )}
        {secondary && (
          <div className="mt-2.5 text-xs text-ink-3">
            {handles.slice(0, 3).map((h, i) => (
              <span key={i} className="mr-2">
                <span className="font-mono text-ink-2">{h}</span>
                {remoteMask[i] && <span className="ml-1 align-middle inline-flex"><FedGlyph size="sm" /></span>}
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-1.5 items-end shrink-0">
        <Button variant="secondary" size="sm" className="px-2.5">View →</Button>
        <button
          type="button"
          aria-label="Dismiss notification"
          className="bg-transparent border-0 py-1 px-2 text-ink-3 hover:text-ink cursor-pointer font-mono text-[11px]"
        >
          dismiss
        </button>
      </div>
    </article>
  )
}

export { CardActivityNotification, CardActivityNotificationGroup }
