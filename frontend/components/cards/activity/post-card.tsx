import * as React from "react"
import Link from "next/link"

import { cn } from "@/lib/utils"
import { Avatar } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import { FedGlyph } from "@/components/layouts/fed-glyph"
import { BuildPhoto } from "@/components/cards/activity/build-card"
import { CardModelChip } from "@/components/cards/models/chip"
import { CardModelLineageNode } from "@/components/cards/models/lineage-node"
import { copy } from "@/lib/copy"

// ── PostHead ──────────────────────────────────────────────────────────────────

const POST_VERB: Record<string, string> = {
  buildActivity:  "built a model",
  published:      "published a model",
  remixActivity:  "remixed a model",
  said:           "posted",
  pinned:         "pinned",
}

interface PostHeadProps extends React.ComponentProps<"div"> {
  handle?: string
  displayName?: string
  avatar?: string
  remote?: boolean
  when?: string
  kind?: string
  verb?: string
  right?: React.ReactNode
}

function PostHead({ className, handle, displayName, avatar, remote, when, kind, verb, right, ...props }: PostHeadProps) {
  const resolvedVerb = verb ?? (kind ? POST_VERB[kind] : "") ?? ""
  const name = handle ? handle.replace(/^@/, "").split("@")[0] : ""
  const profileHref = name ? `/@${name}` : undefined
  // Prefer explicit displayName; fall back to username extracted from handle
  const displayLabel = displayName && displayName !== name ? displayName : name

  return (
    <div className={cn("flex items-start gap-2.5", className)} {...props}>
      {profileHref ? (
        <Link href={profileHref} className="shrink-0 mt-0.5">
          {/* size="md" = size-9 (36px) with correct text-base initial */}
          <Avatar size="md" className="hover:ring-1 hover:ring-rule transition-all">{avatar}</Avatar>
        </Link>
      ) : (
        <Avatar size="md" className="shrink-0 mt-0.5">{avatar}</Avatar>
      )}
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          {profileHref ? (
            <Link href={profileHref} className="text-sm font-semibold text-ink hover:underline leading-tight">
              {displayLabel}
            </Link>
          ) : (
            <span className="text-sm font-semibold text-ink leading-tight">{displayLabel}</span>
          )}
          <span className="font-mono text-xs text-ink-3">{handle}</span>
          {remote && <FedGlyph size="sm" />}
          {resolvedVerb && (
            <>
              <span className="text-ink-3">·</span>
              <span className="text-[13px] text-ink-3">{resolvedVerb}</span>
            </>
          )}
        </div>
      </div>
      {when && (
        <span className="font-mono text-[11.5px] text-ink-3 shrink-0">{when}</span>
      )}
      {right}
    </div>
  )
}

// ── PostActions ───────────────────────────────────────────────────────────────

interface PostActionsProps extends React.ComponentProps<"footer"> {
  onReply?: () => void
  onBoost?: () => void
  onPin?: () => void
  onLike?: () => void
  onShare?: () => void
  liked?: boolean
  boosted?: boolean
  pinned?: boolean
  likeCount?: number
  pinCount?: number
  replyCount?: number
  isPinPending?: boolean
  isLikePending?: boolean
  isBoostPending?: boolean
  shareCopied?: boolean
  extra?: React.ReactNode
}

function PostActions({
  className,
  onReply,
  onBoost,
  onPin,
  onLike,
  onShare,
  liked,
  boosted,
  pinned,
  likeCount,
  pinCount,
  replyCount,
  isPinPending,
  isLikePending,
  isBoostPending,
  shareCopied,
  extra,
  ...props
}: PostActionsProps) {
  const actionCls = "inline-flex items-center gap-1.5 bg-transparent border-0 p-0 font-mono text-[12px] tracking-[0.02em] cursor-pointer transition-colors"

  return (
    <footer
      className={cn("flex items-center gap-4 mt-3 text-[12.5px] text-ink-3", className)}
      {...props}
    >
      <button type="button" onClick={onReply} className={cn(actionCls, "text-ink-3 hover:text-ink")}>
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M9 17l-5-5 5-5M4 12h11a5 5 0 0 1 5 5v0" />
        </svg>
        Reply
      </button>

      <button
        type="button"
        onClick={onBoost}
        disabled={isBoostPending || !onBoost}
        className={cn(actionCls, "disabled:opacity-40 disabled:cursor-not-allowed", boosted ? "text-steel" : "text-ink-3 hover:text-ink")}
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M17 1l4 4-4 4M21 5H9a5 5 0 0 0-5 5v2M7 23l-4-4 4-4M3 19h12a5 5 0 0 0 5-5v-2" />
        </svg>
        {boosted ? 'Boosted' : 'Boost'}
      </button>

      <button
        type="button"
        onClick={onPin}
        disabled={isPinPending || pinned}
        className={cn(actionCls, "disabled:opacity-50", pinned ? "text-steel" : "text-ink-3 hover:text-ink")}
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill={pinned ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5">
          <path d="M12 3v6M8 9h8l-2 5h-4z M12 14v7" />
        </svg>
        {pinned ? 'Pinned' : pinCount != null && pinCount > 0 ? `Pin · ${pinCount}` : 'Pin'}
      </button>

      <button
        type="button"
        onClick={onLike}
        disabled={isLikePending}
        className={cn(actionCls, "disabled:opacity-50", liked ? "text-steel" : "text-ink-3 hover:text-ink")}
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill={liked ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5">
          <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
        </svg>
        {liked
          ? (likeCount != null && likeCount > 0 ? `Liked · ${likeCount}` : 'Liked')
          : (likeCount != null && likeCount > 0 ? `Like · ${likeCount}` : 'Like')}
      </button>

      <button
        type="button"
        onClick={onShare}
        className={cn(actionCls, shareCopied ? "text-steel" : "text-ink-3 hover:text-ink")}
      >
        <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
          <path d="M12 3v14M5 10l7-7 7 7M5 21h14" />
        </svg>
        {shareCopied ? 'Copied!' : 'Share'}
      </button>

      {/* Right side: reply count + any extra node */}
      <span className="ml-auto flex items-center gap-3 font-mono text-[11.5px] text-ink-3">
        {replyCount != null && replyCount > 0 && (
          <span>{replyCount} {replyCount === 1 ? 'reply' : 'replies'}</span>
        )}
        {extra}
      </span>
    </footer>
  )
}

// ── InlineComment (shown inside the card below the action bar) ────────────────

interface InlineCommentItem {
  id: string
  handle: string
  avatar?: string
  when?: string
  body: string
  remote?: boolean
}

function InlineComment({ comment, isFirst }: { comment: InlineCommentItem; isFirst: boolean }) {
  const initial = comment.avatar ?? comment.handle.replace(/^@/, "")[0]?.toUpperCase() ?? "?"
  const profileHref = comment.handle ? `/@${comment.handle.replace(/^@/, "").split("@")[0]}` : undefined

  return (
    <div className={cn("flex gap-3 py-3", !isFirst && "border-t border-rule-soft")}>
      {/* Vertical connector line */}
      <div className="flex flex-col items-center pt-0.5">
        <div className="w-px grow bg-rule-soft" />
      </div>
      {profileHref ? (
        <Link href={profileHref} className="shrink-0">
          <Avatar size="sm" className="size-8 text-[12px] hover:ring-1 hover:ring-rule transition-all">{initial}</Avatar>
        </Link>
      ) : (
        <Avatar size="sm" className="size-8 text-[12px] shrink-0">{initial}</Avatar>
      )}
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-2 mb-1 flex-wrap">
          {profileHref ? (
            <Link href={profileHref} className="text-sm font-semibold text-ink hover:underline">
              {comment.handle.replace(/^@/, "").split("@")[0]}
            </Link>
          ) : (
            <span className="text-sm font-semibold text-ink">{comment.handle.replace(/^@/, "").split("@")[0]}</span>
          )}
          <span className="font-mono text-[11px] text-ink-3">{comment.handle}</span>
          {comment.remote && <FedGlyph size="sm" />}
          <span className="font-mono text-[11px] text-ink-4 ml-auto">{comment.when}</span>
        </div>
        <p className="m-0 text-[14.5px] text-ink-2 leading-relaxed text-pretty">
          {comment.body.replace(/<[^>]+>/g, '')}
        </p>
        <div className="flex gap-4 mt-1.5 font-mono text-[11.5px] text-ink-3">
          <button type="button" className="bg-transparent border-0 p-0 cursor-pointer hover:text-ink">↩ reply</button>
          <button type="button" className="bg-transparent border-0 p-0 cursor-pointer hover:text-ink">↗ thread</button>
        </div>
      </div>
    </div>
  )
}

// ── CardActivityPost ──────────────────────────────────────────────────────────

type PostKind = "buildActivity" | "published" | "remixActivity" | "said"

interface PostCardModel {
  title?: string
  maker?: string
  format?: string
  license?: string
  version?: string
  machine?: string
  material?: string
  thumb?: React.ReactNode
  url?: string
  onBuilt?: () => void
  buildCount?: number
}

interface LineageItem {
  role?: "ancestor" | "current" | "descendant"
  title: string
  maker?: string
  label?: string
  remote?: boolean
  url?: string
}

interface CardActivityPostProps extends React.ComponentProps<"article"> {
  kind: PostKind
  handle?: string
  displayName?: string
  avatar?: string
  remote?: boolean
  when?: string
  note?: string
  photoSurface?: "workbench" | "cnc" | "printer" | "bench" | "paper"
  photoUrl?: string | null
  model?: PostCardModel
  lineage?: LineageItem[]
  inlineComments?: InlineCommentItem[]
  actions?: React.ReactNode
  // Action callbacks
  onReply?: () => void
  onBoost?: () => void
  onPin?: () => void
  onLike?: () => void
  onShare?: () => void
  liked?: boolean
  boosted?: boolean
  pinned?: boolean
  likeCount?: number
  pinCount?: number
  replyCount?: number
  isPinPending?: boolean
  isLikePending?: boolean
  isBoostPending?: boolean
  shareCopied?: boolean
}

function CardActivityPost({
  className,
  kind,
  handle,
  displayName,
  avatar,
  remote,
  when,
  note,
  photoSurface,
  photoUrl,
  model,
  lineage,
  inlineComments,
  actions,
  onReply,
  onBoost,
  onPin,
  onLike,
  onShare,
  liked,
  boosted,
  pinned,
  likeCount,
  pinCount,
  replyCount,
  isPinPending,
  isLikePending,
  isBoostPending,
  shareCopied,
  ...props
}: CardActivityPostProps) {
  return (
    <article className={cn("py-6 border-b border-rule-soft", className)} {...props}>
      <PostHead
        handle={handle}
        displayName={displayName}
        avatar={avatar}
        remote={remote}
        when={when}
        kind={kind}
      />

      {/* Note / caption — steel color for build/published/remix; large serif for said */}
      {note && (
        <p
          className={cn(
            "text-pretty",
            kind === "said"
              ? "mt-3 mb-3.5 font-serif text-[21px] leading-snug text-ink font-normal tracking-tight max-w-prose"
              : "mt-2.5 mb-3 text-[15px] text-steel leading-relaxed"
          )}
        >
          {note}
        </p>
      )}

      {/* ── Build activity ── */}
      {kind === "buildActivity" && (
        <div className="mt-1">
          {(photoSurface || photoUrl) && (
            <BuildPhoto
              surface={photoSurface ?? "workbench"}
              photoUrl={photoUrl}
              caption={model?.machine}
              captionRight={model?.material}
              className="aspect-4/3 mb-3"
            />
          )}
          {model && (
            <CardModelChip
              title={model.title ?? ""}
              maker={model.maker}
              format={model.format}
              href={model.url}
            />
          )}
        </div>
      )}

      {/* ── Published model ── */}
      {kind === "published" && model && (
        <div className="mt-2 overflow-hidden rounded border border-rule bg-paper">
          <div className="flex items-stretch gap-0">
            {/* Compact thumbnail */}
            <div className="w-30 shrink-0 border-r border-rule flex items-center justify-center bg-linear-to-b from-paper to-paper-2 p-2.5">
              {model.thumb ?? (
                <svg viewBox="0 0 24 24" className="size-8 text-rule" fill="none" stroke="currentColor" strokeWidth="1.2">
                  <path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/>
                </svg>
              )}
            </div>
            {/* Info */}
            <div className="flex-1 min-w-0 p-3 flex flex-col justify-between">
              <div>
                <div className="flex gap-1 mb-1.5 flex-wrap">
                  {model.format  && <Badge size="sm">{model.format}</Badge>}
                  {model.license && <Badge size="sm" variant="steel">{model.license}</Badge>}
                  {model.version && <Badge size="sm">{model.version}</Badge>}
                </div>
                <div className="font-serif font-medium text-[15px] leading-snug text-ink mb-0.5">
                  {model.title}
                </div>
                <div className="font-mono text-[11px] text-ink-3">
                  by {model.maker ?? handle}
                  {model.buildCount != null && model.buildCount > 0
                    ? ` · ${copy.models.buildCount(model.buildCount)}`
                    : ' · 0 builds yet · be the first'}
                </div>
              </div>
            </div>
            {/* Arrow link */}
            {model.url && (
              <Link
                href={model.url}
                className="flex items-center px-3.5 text-ink-3 hover:text-ink border-l border-rule transition-colors"
                aria-label={`Open ${model.title}`}
              >
                →
              </Link>
            )}
          </div>
        </div>
      )}

      {/* ── Remix lineage ── */}
      {kind === "remixActivity" && lineage && lineage.length > 0 && (
        <div className="mt-2 p-3.5 rounded border border-rule bg-paper">
          <div className="font-mono text-[11px] uppercase tracking-[0.14em] text-ink-3 mb-3">
            Remix lineage
          </div>
          <div className="flex items-stretch gap-0 overflow-x-auto">
            {lineage.map((node, i) => (
              <React.Fragment key={i}>
                <div className="shrink-0">
                  {node.url ? (
                    <Link href={node.url} className="block no-underline">
                      <CardModelLineageNode
                        role={node.role}
                        title={node.title}
                        maker={node.maker}
                        label={node.label}
                        remote={node.remote}
                      />
                    </Link>
                  ) : (
                    <CardModelLineageNode
                      role={node.role}
                      title={node.title}
                      maker={node.maker}
                      label={node.label}
                      remote={node.remote}
                    />
                  )}
                </div>
                {i < lineage.length - 1 && (
                  <div className="flex items-center px-2.5 shrink-0">
                    <span className="font-mono text-ink-3">→</span>
                  </div>
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
      )}

      <PostActions
        onReply={onReply}
        onBoost={onBoost}
        onPin={onPin}
        onLike={onLike}
        onShare={onShare}
        liked={liked}
        boosted={boosted}
        pinned={pinned}
        likeCount={likeCount}
        pinCount={pinCount}
        replyCount={replyCount}
        isPinPending={isPinPending}
        isLikePending={isLikePending}
        isBoostPending={isBoostPending}
        shareCopied={shareCopied}
        extra={actions}
      />

      {/* Inline replies shown inside the card */}
      {inlineComments && inlineComments.length > 0 && (
        <div className="mt-1">
          {inlineComments.map((c, i) => (
            <InlineComment key={c.id} comment={c} isFirst={i === 0} />
          ))}
        </div>
      )}
    </article>
  )
}

export { CardActivityPost, type InlineCommentItem }
