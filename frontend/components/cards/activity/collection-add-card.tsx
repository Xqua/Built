import * as React from "react"
import Link from "next/link"
import { Avatar } from "@/components/ui/avatar"
import { FedGlyph } from "@/components/layouts/fed-glyph"

interface CollectionAddCardProps {
  handle?: string
  avatar?: string
  remote?: boolean
  when?: string
  collectionSlug?: string
  collectionName?: string
  collectionOwnerUsername?: string
  modelTitle?: string
}

export function CardActivityCollectionAdd({
  handle, avatar, remote, when,
  collectionSlug, collectionName, collectionOwnerUsername, modelTitle,
}: CollectionAddCardProps) {
  const name = handle ? handle.replace(/^@/, "").split("@")[0] : ""
  const profileHref = name ? `/@${name}` : undefined
  const collectionUrl = collectionOwnerUsername && collectionSlug
    ? `/@${collectionOwnerUsername}/collections/${collectionSlug}`
    : undefined

  return (
    <article className="py-5 border-b border-rule-soft flex items-start gap-2.5">
      {profileHref ? (
        <Link href={profileHref} className="shrink-0 mt-0.5">
          <Avatar size="sm" className="size-9 text-sm hover:ring-1 hover:ring-rule transition-all">{avatar}</Avatar>
        </Link>
      ) : (
        <Avatar size="sm" className="size-9 text-sm shrink-0 mt-0.5">{avatar}</Avatar>
      )}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap mb-1">
          {profileHref ? (
            <Link href={profileHref} className="text-sm font-semibold text-ink hover:underline">{name}</Link>
          ) : (
            <span className="text-sm font-semibold text-ink">{name}</span>
          )}
          <span className="font-mono text-xs text-ink-3">{handle}</span>
          {remote && <FedGlyph size="sm" />}
        </div>
        <p className="text-[13px] text-ink-2 leading-relaxed">
          {"Added "}
          {modelTitle ? <span className="font-medium text-ink">{modelTitle}</span> : "a model"}
          {" to "}
          {collectionUrl ? (
            <Link href={collectionUrl} className="font-medium text-ink hover:underline">
              {collectionName ?? collectionSlug ?? "a collection"}
            </Link>
          ) : (
            <span className="font-medium text-ink">{collectionName ?? "a collection"}</span>
          )}
        </p>
      </div>
      {when && <span className="font-mono text-[11.5px] text-ink-3 shrink-0 mt-0.5">{when}</span>}
    </article>
  )
}
