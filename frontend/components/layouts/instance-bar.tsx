"use client"

import * as React from "react"

import { cn } from "@/lib/utils"
import { INSTANCE } from "@/lib/constants"
import { FedGlyph } from "@/components/layouts/fed-glyph"
import { DebugServerSwitcher } from "@/components/layouts/debug-server-switcher"
import { getDebugDomain } from "@/lib/debug-server"

interface InstanceBarProps extends React.ComponentProps<"div"> {
  instance?: string
  operator?: string
  instances?: number
  message?: React.ReactNode
  right?: React.ReactNode
}

function InstanceBar({
  className,
  instance,
  operator = INSTANCE.operator,
  instances,
  message,
  right,
  ...props
}: InstanceBarProps) {
  // Resolve the displayed instance from the debug switcher (dev) when set, so
  // the "You're using …" label tracks the active backend instead of the static
  // build-time NEXT_PUBLIC_INSTANCE_DOMAIN.
  const [activeInstance, setActiveInstance] = React.useState<string>(
    instance ?? INSTANCE.domain
  )
  React.useEffect(() => {
    if (instance !== undefined) return
    const debug = getDebugDomain()
    if (debug) setActiveInstance(debug)
  }, [instance])
  const resolvedInstance = instance ?? activeInstance
  const defaultMessage = (
    <>
      You&apos;re using{" "}
      <strong className="font-semibold text-ink">
        <span className="font-mono">{resolvedInstance}</span>
      </strong>
      {operator && (
        <> · operated by <span className="border-b border-rule text-ink-2">@{operator}</span></>
      )}
      {instances !== undefined && instances > 0 && (
        <> · connected to <span className="font-mono tabular-nums">{instances}</span> other servers</>
      )}
    </>
  )

  return (
    <div
      className={cn("bg-paper-2 border-b border-rule", className)}
      {...props}
    >
      <div className="mx-auto max-w-[1280px] px-8 py-1.5 flex justify-between items-center text-xs text-ink-3">
        <div className="flex items-center gap-3.5">
          <FedGlyph size="sm" />
          <span>{message ?? defaultMessage}</span>
          {process.env.NODE_ENV === 'development' && <DebugServerSwitcher />}
        </div>
        {right && <div className="flex gap-4">{right}</div>}
      </div>
    </div>
  )
}

export { InstanceBar }
