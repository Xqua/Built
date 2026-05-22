import * as React from "react"
import Link from "next/link"
import { Avatar } from "@/components/ui/avatar"
import { FedGlyph } from "@/components/layouts/fed-glyph"
import { CardModelChip } from "@/components/cards/models/chip"

interface BoostCardProps {
  handle?: string
  avatar?: string
  remote?: boolean
  when?: string
  boostedUsername?: string
  boostedModelSlug?: string
  boostedModelTitle?: string
  boostedModelFormat?: string
}

export function CardActivityBoost({
  handle, avatar, remote, when,
  boostedUsername, boostedModelSlug, boostedModelTitle, boostedModelFormat,
}: BoostCardProps) {
  const name = handle ? handle.replace(/^@/, "").split("@")[0] : ""
  const profileHref = name ? `/@${name}` : undefined
  const modelUrl = boostedUsername && boostedModelSlug
    ? `/${boostedUsername}/${boostedModelSlug}`
    : undefined

  return (
    <article className="py-5 border-b border-rule-soft">
      <div className="flex items-center gap-2.5 mb-3">
        {profileHref ? (
          <Link href={profileHref} className="shrink-0">
            <Avatar size="sm" className="size-9 text-sm hover:ring-1 hover:ring-rule transition-all">{avatar}</Avatar>
          </Link>
        ) : (
          <Avatar size="sm" className="size-9 text-sm shrink-0">{avatar}</Avatar>
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            {profileHref ? (
              <Link href={profileHref} className="text-sm font-semibold text-ink hover:underline">{name}</Link>
            ) : (
              <span className="text-sm font-semibold text-ink">{name}</span>
            )}
            <span className="font-mono text-xs text-ink-3">{handle}</span>
            {remote && <FedGlyph size="sm" />}
            <span className="text-ink-4">·</span>
            <span className="text-[13px] text-ink-3">boosted</span>
          </div>
        </div>
        {when && <span className="font-mono text-[11.5px] text-ink-3 shrink-0">{when}</span>}
      </div>

      {boostedModelTitle && (
        <CardModelChip
          title={boostedModelTitle}
          maker={boostedUsername}
          format={boostedModelFormat}
          href={modelUrl}
        />
      )}
    </article>
  )
}
