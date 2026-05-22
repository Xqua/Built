import * as React from "react"
import Link from "next/link"
import { Avatar } from "@/components/ui/avatar"
import { FedGlyph } from "@/components/layouts/fed-glyph"

interface NoteCardProps {
  handle?: string
  avatar?: string
  remote?: boolean
  when?: string
  content?: string
}

export function CardActivityNote({ handle, avatar, remote, when, content }: NoteCardProps) {
  const name = handle ? handle.replace(/^@/, "").split("@")[0] : ""
  const profileHref = name ? `/@${name}` : undefined
  const plain = content ? content.replace(/<[^>]+>/g, '') : ''

  return (
    <article className="py-5 border-b border-rule-soft">
      <div className="flex items-start gap-2.5">
        {profileHref ? (
          <Link href={profileHref} className="shrink-0 mt-0.5">
            <Avatar size="sm" className="size-9 text-sm hover:ring-1 hover:ring-rule transition-all">{avatar}</Avatar>
          </Link>
        ) : (
          <Avatar size="sm" className="size-9 text-sm shrink-0 mt-0.5">{avatar}</Avatar>
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap mb-2">
            {profileHref ? (
              <Link href={profileHref} className="text-sm font-semibold text-ink hover:underline">{name}</Link>
            ) : (
              <span className="text-sm font-semibold text-ink">{name}</span>
            )}
            <span className="font-mono text-xs text-ink-3">{handle}</span>
            {remote && <FedGlyph size="sm" />}
          </div>
          {plain && (
            <p className="font-sans text-[15.5px] text-ink leading-relaxed text-pretty">{plain}</p>
          )}
        </div>
        {when && <span className="font-mono text-[11.5px] text-ink-3 shrink-0 mt-0.5">{when}</span>}
      </div>
    </article>
  )
}
