// use client: useState for reply/thread open state
"use client"

import { useState } from 'react'
import Link from 'next/link'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { FormModelComment } from '@/components/forms/models/comment'
import { useModelComments, usePostComment } from '@/lib/queries/models'
import { ROUTES } from '@/lib/constants'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface CommentRecord {
  id: string
  author_username: string
  author_display_name: string
  content_html: string
  published_at: string
  in_reply_to_id: string | null
  is_remote?: boolean
}

interface CommentThreadProps {
  /** Actor who owns the model (comment endpoint: /users/{modelUsername}/{modelSlug}/comments) */
  modelUsername: string
  modelSlug: string
  /** JWT of the logged-in user — undefined = read-only mode */
  token?: string
  /** Display name for the section heading */
  heading?: string
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function relativeTime(iso: string): string {
  try {
    const ms = Date.now() - new Date(iso).getTime()
    const mins = Math.floor(ms / 60000)
    if (mins < 60) return `${mins}m ago`
    const hours = Math.floor(mins / 60)
    if (hours < 24) return `${hours}h ago`
    const days = Math.floor(hours / 24)
    if (days < 7) return `${days}d ago`
    return new Date(iso).toLocaleDateString('en', { month: 'short', day: 'numeric' })
  } catch { return '' }
}

function extractDomain(idUrl: string): string {
  try { return new URL(idUrl).host } catch { return '' }
}

// ---------------------------------------------------------------------------
// CommentThread
// ---------------------------------------------------------------------------
export function CommentThread({ modelUsername, modelSlug, token, heading = 'Comments' }: CommentThreadProps) {
  const [replyToId, setReplyToId] = useState<string | null>(null)
  const [expandedThreads, setExpandedThreads] = useState<Set<string>>(new Set())

  const { data: commentsData, isLoading, isError, refetch } = useModelComments(modelUsername, modelSlug)
  const { mutateAsync: postComment, isPending: commentPending } = usePostComment()

  // Normalise SDK envelope
  const comments: CommentRecord[] = (() => {
    const payload =
      commentsData && typeof commentsData === 'object' && 'data' in (commentsData as object)
        ? (commentsData as { data: unknown }).data
        : commentsData
    if (!payload || typeof payload !== 'object') return []
    const arr = (payload as Record<string, unknown>).comments
    return Array.isArray(arr) ? (arr as CommentRecord[]) : []
  })()

  const topLevel = comments.filter((c) => !c.in_reply_to_id)
  const repliesFor = (parentId: string) =>
    comments.filter((c) => String(c.in_reply_to_id) === parentId)

  const remoteServers = new Set(
    comments
      .filter((c) => c.is_remote)
      .map((c) => extractDomain(c.id))
      .filter(Boolean)
  ).size

  function toggleThread(id: string) {
    setExpandedThreads((prev) => {
      const next = new Set(prev)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })
  }

  const renderComment = (c: CommentRecord, depth = 0): React.ReactNode => {
    const id = c.id
    const displayName = c.author_display_name || c.author_username
    const initial = displayName[0]?.toUpperCase() ?? '?'
    const domain = extractDomain(id)
    const handle = c.author_username
      ? `@${c.author_username}${domain ? `@${domain}` : ''}`
      : ''
    const replies = repliesFor(id)
    const isReplying = replyToId === id
    const threadOpen = expandedThreads.has(id)

    return (
      <div key={id} className={depth > 0 ? 'ml-10 border-l-2 border-rule pl-4' : ''}>
        <div className="flex gap-3 py-4 border-b border-rule last:border-b-0">
          <Avatar size="sm" className="shrink-0 mt-0.5">{initial}</Avatar>
          <div className="flex-1 min-w-0">
            {/* Header */}
            <div className="flex items-center gap-1.5 mb-1.5">
              <span className="text-[14px] font-medium text-ink leading-none">{displayName}</span>
              {handle && (
                <span className="font-mono text-[11px] text-ink-3 truncate">{handle}</span>
              )}
              {c.is_remote && (
                <span className="text-[10px] text-steel shrink-0" title="From a connected server">◇</span>
              )}
              <span className="font-mono text-[11px] text-ink-3 ml-auto shrink-0">
                {relativeTime(c.published_at)}
              </span>
            </div>
            {/* Content */}
            <div
              className="text-[14px] text-ink-2 leading-relaxed [&_p]:mb-1 [&_p:last-child]:mb-0"
              dangerouslySetInnerHTML={{ __html: c.content_html }}
            />
            {/* Actions */}
            <div className="flex gap-3 mt-2">
              {token && (
                <button
                  onClick={() => setReplyToId(isReplying ? null : id)}
                  className="font-mono text-[11px] text-ink-3 hover:text-ink transition-colors"
                >
                  {isReplying ? '↩ cancel' : '→ reply'}
                </button>
              )}
              {replies.length > 0 && (
                <button
                  onClick={() => toggleThread(id)}
                  className="font-mono text-[11px] text-ink-3 hover:text-ink transition-colors"
                >
                  {threadOpen ? '↑ hide thread' : `open thread (${replies.length})`}
                </button>
              )}
            </div>
            {/* Inline reply form */}
            {isReplying && token && (
              <div className="mt-3">
                <FormModelComment
                  initialValue={`@${c.author_username} `}
                  onSubmit={async ({ content }) => {
                    await postComment({
                      username: modelUsername,
                      slug: modelSlug,
                      body: { content, in_reply_to_id: id },
                      token,
                    })
                    setReplyToId(null)
                  }}
                  disabled={commentPending}
                />
              </div>
            )}
          </div>
        </div>
        {/* Nested replies */}
        {threadOpen && replies.map((r) => renderComment(r, depth + 1))}
      </div>
    )
  }

  return (
    <section aria-label={heading}>
      {/* Header */}
      <header className="flex items-baseline gap-2.5 mb-4 pb-2 border-b border-rule">
        <h2 className="font-serif text-[20px] font-medium m-0">{heading}</h2>
        {comments.length > 0 && (
          <span className="text-[13px] text-ink-3">· {comments.length}</span>
        )}
        {remoteServers > 0 && (
          <span className="font-mono text-[11px] text-ink-3 ml-auto">
            synced · {remoteServers} {remoteServers === 1 ? 'server' : 'servers'}
          </span>
        )}
      </header>

      {/* Loading */}
      {isLoading && (
        <div className="space-y-3 mb-6">
          {[0, 1].map((i) => (
            <div key={i} className="flex gap-3 py-4 animate-pulse">
              <div className="size-8 rounded-full bg-paper-2 shrink-0" />
              <div className="flex-1 space-y-2">
                <div className="h-3 w-32 bg-paper-2 rounded" />
                <div className="h-3 w-full bg-paper-2 rounded" />
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Error */}
      {isError && (
        <div className="mb-6 flex items-center gap-3">
          <p className="text-sm text-ink-3 font-mono">Could not load comments.</p>
          <Button variant="secondary" size="sm" onClick={() => void refetch()}>Retry</Button>
        </div>
      )}

      {/* Comment list */}
      {!isLoading && !isError && (
        <div className="mb-6">
          {topLevel.length === 0 ? (
            <p className="text-[14px] text-ink-3 italic mb-4">No comments yet — be the first.</p>
          ) : (
            topLevel.map((c) => renderComment(c))
          )}
        </div>
      )}

      {/* Post form or sign-in prompt */}
      {token ? (
        <div>
          <FormModelComment
            onSubmit={async ({ content }) => {
              await postComment({
                username: modelUsername,
                slug: modelSlug,
                body: { content },
                token,
              })
            }}
            disabled={commentPending}
          />
          <p className="font-mono text-[11px] text-ink-3 mt-2">Markdown supported.</p>
        </div>
      ) : (
        <p className="font-mono text-[12px] text-ink-3">
          <Link href={ROUTES.signin} className="underline hover:text-ink">Sign in</Link>
          {' to comment'}
        </p>
      )}
    </section>
  )
}
