// use client: needs useState for dialog open state and onClick handlers
"use client"

import { useState } from 'react'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { useModel, useModelBuilds, useModelLineage, useModelComments, useModelFiles, usePostComment, useLikeModel, useBookmarkModel } from '@/lib/queries/models'
import { useActor } from '@/lib/queries/actors'
import { CardModelSummarySkeleton } from '@/components/cards/models/summary'
import { CardModelFileRow } from '@/components/cards/models/file-row'
import { CardModelLineageNode } from '@/components/cards/models/lineage-node'
import { CardModelVersionRow } from '@/components/cards/models/version-row'
import { ButtonModelPin } from '@/components/buttons/models/pin'
import { ButtonActorFollow } from '@/components/buttons/actors/follow'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { Avatar } from '@/components/ui/avatar'
import { baseUrl } from '@/lib/sdk'
import { copy } from '@/lib/copy'
import { ROUTES } from '@/lib/constants'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { ModelViewer } from '@/components/viewer/model-viewer'
import { CardBuildActivity } from '@/components/cards/activity/build'
import type { BuildItem } from '@/components/cards/activity/build'
import { FormModelComment } from '@/components/forms/models/comment'
import { Stat } from '@/components/ui/stat'

// Renders Markdown content using the design system's ink/paper typography.
function MarkdownBody({ content }: { content: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkGfm]}
      components={{
        p: ({ children }) => <p className="text-[15px] text-ink-2 leading-relaxed mb-3 last:mb-0">{children}</p>,
        h1: ({ children }) => <h1 className="font-serif text-[22px] font-medium text-ink mt-5 mb-2">{children}</h1>,
        h2: ({ children }) => <h2 className="font-serif text-[18px] font-medium text-ink mt-4 mb-2">{children}</h2>,
        h3: ({ children }) => <h3 className="font-serif text-[16px] font-medium text-ink mt-3 mb-1">{children}</h3>,
        ul: ({ children }) => <ul className="list-disc pl-5 mb-3 space-y-1 text-[15px] text-ink-2">{children}</ul>,
        ol: ({ children }) => <ol className="list-decimal pl-5 mb-3 space-y-1 text-[15px] text-ink-2">{children}</ol>,
        li: ({ children }) => <li className="leading-relaxed">{children}</li>,
        strong: ({ children }) => <strong className="font-semibold text-ink">{children}</strong>,
        em: ({ children }) => <em className="italic">{children}</em>,
        code: ({ children, className }) => {
          const isBlock = !!className
          return isBlock
            ? <code className="block font-mono text-[13px] bg-paper-2 border border-rule rounded px-3 py-2 mb-3 overflow-x-auto">{children}</code>
            : <code className="font-mono text-[13px] bg-paper-2 border border-rule rounded px-1 py-0.5">{children}</code>
        },
        pre: ({ children }) => <pre className="mb-3">{children}</pre>,
        blockquote: ({ children }) => <blockquote className="border-l-2 border-rule pl-4 text-ink-3 italic mb-3">{children}</blockquote>,
        a: ({ href, children }) => <a href={href} className="text-steel underline underline-offset-2 hover:opacity-70" target="_blank" rel="noopener noreferrer">{children}</a>,
        hr: () => <hr className="border-rule my-4" />,
      }}
    >
      {content}
    </ReactMarkdown>
  )
}

// Lazy-load the "I built this" dialog — it includes react-hook-form + zod (~73 KB gz).
// It is only opened on explicit user interaction, so it is never part of the initial JS.
const DialogModelBuilt = dynamic(
  () => import('@/components/dialogs/models/built').then((m) => ({ default: m.DialogModelBuilt })),
  { ssr: false },
)

interface Props {
  username: string
  slug: string
  initialModel: unknown
  initialActor: unknown
  token: string | undefined
  builderUsername: string | undefined
}

function safeStr(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback
}
function safeNum(v: unknown, fallback = 0): number {
  return typeof v === 'number' ? v : fallback
}
function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}
function formatDate(iso: string | undefined): string {
  if (!iso) return '—'
  try {
    return new Date(iso).toLocaleDateString('en', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    })
  } catch {
    return iso
  }
}
function relativeTime(iso: string | undefined): string {
  if (!iso) return ''
  try {
    const diffMs = Date.now() - new Date(iso).getTime()
    const diffDay = Math.floor(diffMs / 86400000)
    if (diffDay < 1) return 'today'
    if (diffDay === 1) return '1 day ago'
    if (diffDay < 7) return `${diffDay} days ago`
    const diffWeek = Math.floor(diffDay / 7)
    if (diffWeek < 5) return `${diffWeek} ${diffWeek === 1 ? 'week' : 'weeks'} ago`
    const diffMonth = Math.floor(diffDay / 30)
    if (diffMonth < 12) return `${diffMonth} ${diffMonth === 1 ? 'month' : 'months'} ago`
    return `${Math.floor(diffMonth / 12)} years ago`
  } catch {
    return ''
  }
}

export function ModelDetailClient({
  username,
  slug,
  initialModel,
  initialActor,
  token,
  builderUsername,
}: Props) {
  const [builtDialogOpen, setBuiltDialogOpen] = useState(false)
  const [replyToId, setReplyToId] = useState<string | null>(null)
  const [expandedThreads, setExpandedThreads] = useState<Set<string>>(new Set())

  const { data: modelData, isLoading: modelLoading } = useModel(username, slug, {
    initialData: initialModel,
  })
  const { mutate: toggleLike, isPending: likePending } = useLikeModel()
  const { mutate: toggleBookmark, isPending: bookmarkPending } = useBookmarkModel()
  const { data: actorData } = useActor(username, { initialData: initialActor })
  const { data: buildsData } = useModelBuilds(username, slug)
  const { data: lineageData } = useModelLineage(username, slug)
  const { data: commentsData } = useModelComments(username, slug)
  const { data: filesData } = useModelFiles(username, slug)
  const { mutateAsync: postComment, isPending: commentPending } = usePostComment()

  const model =
    modelData && typeof modelData === 'object' && 'data' in (modelData as object)
      ? (modelData as { data: Record<string, unknown> }).data
      : (modelData as Record<string, unknown> | undefined)

  const actor =
    actorData && typeof actorData === 'object' && 'data' in (actorData as object)
      ? (actorData as { data: Record<string, unknown> }).data
      : (actorData as Record<string, unknown> | undefined)

  // ── Loading state ────────────────────────────────────────────────
  if (modelLoading && !model) {
    return (
      <div className="container-page py-8 space-y-6">
        <CardModelSummarySkeleton />
      </div>
    )
  }

  // ── Not found ────────────────────────────────────────────────────
  if (!model) {
    return (
      <div className="container-page py-8">
        <p className="text-ink-3">Model not found.</p>
      </div>
    )
  }

  // ── Field extraction ─────────────────────────────────────────────
  const modelName = safeStr(model.name, slug)
  const description = safeStr(model.description)
  const fileSize = model.file_size != null ? Number(model.file_size) : null
  const contentHash = safeStr(model.content_hash)
  const derivedFrom = safeStr(model.derived_from)
  const remixCount = safeNum(model.remix_count ?? model.remixes_count)
  const buildCount = safeNum(model.built_count ?? model.build_count)
  const pinCount = safeNum(model.pin_count ?? model.pins_count)
  const liked = Boolean(model.liked_by_viewer ?? false)
  const bookmarked = Boolean(model.bookmarked_by_viewer ?? false)
  const pinned = Boolean(model.pinned_by_viewer ?? false)
  const likeCount = safeNum(model.like_count)
  const viewCount = safeNum(model.view_count ?? model.views_count)
  const modelFormat = safeStr(model.format)
  const modelLicense = safeStr(model.license)
  const modelVersion = safeStr(model.version)
  const publishedAt = safeStr(model.published_at) || safeStr(model.created_at)
  const updatedAt = safeStr(model.updated_at)

  // Specs — stored as JSONB on the version, surfaced here
  const modelSpecs = (model.specs && typeof model.specs === 'object')
    ? model.specs as Record<string, unknown>
    : null
  const specBbox = modelSpecs && typeof modelSpecs['bbox_x_mm'] === 'number'
    ? {
        x: modelSpecs['bbox_x_mm'] as number,
        y: modelSpecs['bbox_y_mm'] as number,
        z: modelSpecs['bbox_z_mm'] as number,
      }
    : null
  const specVolume = typeof modelSpecs?.['volume_cm3'] === 'number'
    ? (modelSpecs['volume_cm3'] as number)
    : null
  const specHardware = typeof modelSpecs?.['hardware'] === 'string'
    ? modelSpecs['hardware'] as string
    : null
  const specTolerance = typeof modelSpecs?.['tolerance'] === 'string'
    ? modelSpecs['tolerance'] as string
    : null

  const downloadUrl = safeStr(model.file_url) || null

  const buildsPayload = (buildsData as { data?: Record<string, unknown> } | undefined)?.data ?? buildsData
  const builds = Array.isArray((buildsPayload as Record<string, unknown> | undefined)?.builds)
    ? ((buildsPayload as Record<string, unknown>).builds as BuildItem[])
    : []

  // Lineage
  const lineagePayload = (lineageData as { data?: Record<string, unknown> } | undefined)?.data ?? lineageData
  const lineageAncestors: Array<Record<string, unknown>> = (() => {
    if (!lineagePayload || typeof lineagePayload !== 'object') return []
    const arr = (lineagePayload as Record<string, unknown>).ancestors
    return Array.isArray(arr) ? arr as Array<Record<string, unknown>> : []
  })()
  const lineageDescendants: Array<Record<string, unknown>> = (() => {
    if (!lineagePayload || typeof lineagePayload !== 'object') return []
    const arr = (lineagePayload as Record<string, unknown>).descendants
    return Array.isArray(arr) ? arr as Array<Record<string, unknown>> : []
  })()

  // Comments
  const commentsPayload = (commentsData as { data?: Record<string, unknown> } | undefined)?.data ?? commentsData
  const comments: Array<Record<string, unknown>> = (() => {
    if (!commentsPayload || typeof commentsPayload !== 'object') return []
    const arr = (commentsPayload as Record<string, unknown>).comments
    return Array.isArray(arr) ? arr as Array<Record<string, unknown>> : []
  })()

  // Files
  const filesPayload = (filesData as { data?: Record<string, unknown> } | undefined)?.data ?? filesData
  const modelFiles: Array<Record<string, unknown>> = (() => {
    if (!filesPayload || typeof filesPayload !== 'object') return []
    const arr = (filesPayload as Record<string, unknown>).files
    return Array.isArray(arr) ? arr as Array<Record<string, unknown>> : []
  })()

  // Parameters — richer format if available (name, description, default, minimum, maximum, unit)
  type ParamRich = { name: string; description?: string; default?: unknown; value?: unknown; minimum?: unknown; maximum?: unknown; unit?: string }
  const parameters: ParamRich[] = (() => {
    const raw = model.parameters
    if (!raw || typeof raw !== 'object') return []
    if (Array.isArray(raw)) return raw as ParamRich[]
    return Object.entries(raw as Record<string, unknown>).map(([name, value]) => ({ name, value }))
  })()

  // Version history
  type VersionEntry = { tag: string; note: string; date: string }
  const versions: VersionEntry[] = (() => {
    const raw = model.versions ?? model.version_history
    if (!Array.isArray(raw)) return []
    return (raw as Array<Record<string, unknown>>).map((v) => ({
      tag: safeStr(v.tag ?? v.version),
      note: safeStr(v.note ?? v.message ?? v.description),
      date: formatDate(safeStr(v.date ?? v.created_at) || undefined),
    }))
  })()

  const hasLineage = derivedFrom || lineageAncestors.length > 0 || lineageDescendants.length > 0

  // ── Breadcrumb ───────────────────────────────────────────────────
  const breadcrumb = (
    <nav className="font-mono text-[12px] text-ink-3 tracking-[0.02em] mb-5">
      <Link href={ROUTES.home} className="hover:text-ink transition-colors">
        Browse
      </Link>
      {' / '}
      <Link href={ROUTES.actorProfile(username)} className="hover:text-ink transition-colors">
        @{username}
      </Link>
      {' / '}
      <span className="text-ink">{modelName}</span>
      {contentHash && (
        <span className="text-ink-4 ml-2.5">
          {'· at sha '}
          <span className="tabular-nums">
            {(contentHash.startsWith('sha256:') ? contentHash.slice(7) : contentHash).slice(0, 7)}
          </span>
        </span>
      )}
    </nav>
  )

  return (
    <div className="container-page py-6">
      {breadcrumb}

      {/* ── Two-column layout ─────────────────────────────────────── */}
      <div
        className="grid gap-10"
        style={{ gridTemplateColumns: '1fr 380px' }}
      >
        {/* ── LEFT COLUMN ─────────────────────────────────────────── */}
        <div>
          {/* 3D Viewer */}
          <div className="relative w-full overflow-hidden rounded border border-rule" style={{ aspectRatio: '16/9' }}>
            {downloadUrl ? (
              <ModelViewer
                fileUrl={downloadUrl}
                thumbnailUrl={safeStr(model.thumbnail_url) || undefined}
              />
            ) : (
              <div
                data-testid="viewer-placeholder"
                className="absolute inset-0 bg-paper-2 flex items-center justify-center text-ink-3 text-sm"
              >
                {copy.models.viewerPlaceholder}
              </div>
            )}
          </div>

          {/* Badge row */}
          <div className="flex gap-2 flex-wrap mt-3 mb-4">
            {modelFormat && (
              <Badge variant="default">
                <span className="font-mono">{modelFormat}</span>
              </Badge>
            )}
            {modelLicense && (
              <Badge variant="steel">{modelLicense}</Badge>
            )}
            {parameters.length > 0 && (
              <Badge variant="secondary">
                <span className="font-mono">parametric</span>
              </Badge>
            )}
            {derivedFrom && (
              <Badge variant="federation">remix</Badge>
            )}
            {modelVersion && (
              <Badge variant="outline">
                <span className="font-mono">{modelVersion}</span>
              </Badge>
            )}
          </div>

          {/* Title */}
          <h1 className="text-hero tracking-tight mb-2">
            {modelName}
          </h1>

          {/* Byline */}
          <div className="font-sans text-[13px] text-ink-3 mb-5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <Link
              href={ROUTES.actorProfile(username)}
              className="text-ink hover:underline font-medium"
            >
              {safeStr(actor?.name ?? actor?.preferredUsername, username)}
            </Link>
            <span className="font-mono text-ink-4">{`@${username}`}</span>
            {publishedAt && (
              <>
                <span className="text-rule">·</span>
                <span>{`published ${formatDate(publishedAt)}`}</span>
              </>
            )}
            {updatedAt && updatedAt !== publishedAt && (
              <>
                <span className="text-rule">·</span>
                <span>{`updated ${relativeTime(updatedAt)}`}</span>
              </>
            )}
            {viewCount > 0 && (
              <>
                <span className="text-rule">·</span>
                <span className="tabular-nums">{`${viewCount.toLocaleString()} views`}</span>
              </>
            )}
          </div>

          {/* About this model */}
          {description && (
            <section className="mb-8">
              <h2 className="font-serif text-[18px] font-medium mb-2">{copy.models.aboutSection}</h2>
              <MarkdownBody content={description} />
            </section>
          )}

          {/* ── Parameters table ──────────────────────────────────── */}
          {parameters.length > 0 && (
            <section className="mb-10">
              <header className="flex justify-between items-baseline mb-3 pb-2 border-b border-rule">
                <h2 className="font-serif text-[18px] font-medium m-0">Parameters</h2>
                <span className="font-mono text-[11px] text-ink-3 tracking-[0.04em]">read-only · editable params land v0.2</span>
              </header>
              <table className="w-full font-mono text-[12.5px] tabular-nums border-collapse">
                <thead>
                  <tr className="text-ink-3 text-[10px] uppercase tracking-[0.07em]">
                    <th className="text-left py-1.5 font-medium w-[22%]">Name</th>
                    <th className="text-left py-1.5 font-medium w-[35%]">Description</th>
                    <th className="text-right py-1.5 font-medium pr-4 w-[14%]">Default</th>
                    <th className="text-right py-1.5 font-medium pr-4 w-[18%]">Range</th>
                    <th className="text-right py-1.5 font-medium w-[11%]">Unit</th>
                  </tr>
                </thead>
                <tbody>
                  {parameters.map((p) => {
                    const displayValue = p.default ?? p.value
                    const rangeStr = (p.minimum != null && p.maximum != null)
                      ? `${p.minimum} – ${p.maximum}`
                      : ''
                    return (
                      <tr key={p.name} className="border-t border-rule-soft">
                        <td className="py-2 text-ink">{p.name}</td>
                        <td className="py-2 text-ink-3 text-[12px]">{p.description ?? ''}</td>
                        <td className="py-2 text-right pr-4 text-ink">{displayValue != null ? String(displayValue) : '—'}</td>
                        <td className="py-2 text-right pr-4 text-ink-3">{rangeStr}</td>
                        <td className="py-2 text-right text-ink-3">{p.unit ?? ''}</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </section>
          )}

          {/* ── Builds section ────────────────────────────────────── */}
          <section className="mb-10">
            <header className="flex justify-between items-baseline mb-4 pb-2 border-b border-rule">
              <div className="flex items-baseline gap-2.5">
                <h2 className="font-serif text-[18px] font-medium m-0">{copy.models.buildsHeading}</h2>
                <span className="text-[13px] text-ink-3">
                  {copy.models.buildCount(buildCount)}
                  {' · '}
                  {copy.models.mostRecentFirst}
                </span>
              </div>
              {builds.length > 0 && (
                <Link
                  href={`${ROUTES.actorProfile(username)}/${slug}/builds`}
                  className="font-mono text-[12px] text-steel hover:text-steel-2 transition-colors"
                >
                  {copy.models.seeAllBuilds}
                </Link>
              )}
            </header>

            {builds.length === 0 ? (
              <p className="text-[14px] text-ink-3 italic">
                {copy.models.noBuildersYet}
              </p>
            ) : (
              <div className="grid grid-cols-4 gap-3">
                {builds.slice(0, 4).map((build, i) => (
                  <CardBuildActivity key={build.id ?? i} build={build} />
                ))}
              </div>
            )}
          </section>

          {/* ── Lineage section ───────────────────────────────────── */}
          {hasLineage && (
            <section className="mb-10">
              <header className="flex justify-between items-baseline mb-3 pb-2 border-b border-rule">
                <div className="flex items-baseline gap-2.5">
                  <h2 className="font-serif text-[18px] font-medium m-0">{copy.models.lineageHeading}</h2>
                  {lineageAncestors.length > 0 && (
                    <span className="text-[13px] text-ink-3">
                      {copy.models.lineageDerivedFrom(lineageAncestors.length)}
                    </span>
                  )}
                  {lineageDescendants.length > 0 && (
                    <span className="text-[13px] text-ink-3">
                      {' · '}
                      {copy.models.lineageDownstream(lineageDescendants.length)}
                    </span>
                  )}
                </div>
                <Link
                  href={`${ROUTES.actorProfile(username)}/${slug}/builds`}
                  className="font-mono text-[12px] text-steel hover:text-steel-2 transition-colors"
                >
                  Open full graph →
                </Link>
              </header>
              <div className="flex flex-wrap gap-3 items-center">
                {lineageAncestors.map((node, i) => (
                  <CardModelLineageNode
                    key={String(node.slug ?? i)}
                    role="ancestor"
                    title={String(node.name ?? node.slug ?? '')}
                    maker={String(node.author ?? node.actor_username ?? '')}
                  />
                ))}
                {(lineageAncestors.length > 0 || lineageDescendants.length > 0) && (
                  <CardModelLineageNode
                    role="current"
                    title={modelName}
                    maker={username}
                  />
                )}
                {lineageDescendants.map((node, i) => (
                  <CardModelLineageNode
                    key={String(node.slug ?? i)}
                    role="descendant"
                    title={String(node.name ?? node.slug ?? '')}
                    maker={String(node.author ?? node.actor_username ?? '')}
                  />
                ))}
                {lineageAncestors.length === 0 && lineageDescendants.length === 0 && derivedFrom && (
                  <p className="font-mono text-sm text-ink-3">
                    {copy.models.remixedFrom(derivedFrom)}
                  </p>
                )}
              </div>
            </section>
          )}

          {/* ── Comments section ──────────────────────────────────── */}
          <section>
            {(() => {
              const remoteServers = new Set(
                comments.filter((c) => c.is_remote).map((c) => {
                  try { return new URL(String(c.id ?? '')).host } catch { return '' }
                }).filter(Boolean)
              ).size
              return (
                <header className="flex items-baseline gap-2.5 mb-4 pb-2 border-b border-rule">
                  <h2 className="font-serif text-[18px] font-medium m-0">{copy.models.commentsHeading}</h2>
                  {comments.length > 0 && (
                    <span className="text-[13px] text-ink-3">· {comments.length}</span>
                  )}
                  {remoteServers > 0 && (
                    <span className="font-mono text-[11px] text-ink-3 ml-auto">
                      synced · {remoteServers} {remoteServers === 1 ? 'server' : 'servers'}
                    </span>
                  )}
                </header>
              )
            })()}

            {(() => {
              // Group into top-level and replies
              const topLevel = comments.filter((c) => !c.in_reply_to_id)
              const repliesFor = (parentId: string) =>
                comments.filter((c) => String(c.in_reply_to_id) === parentId)

              const renderComment = (c: Record<string, unknown>, depth = 0) => {
                const id = String(c.id ?? '')
                const username_ = safeStr(c.author_username ?? c.actor_username ?? c.author)
                const displayName = safeStr(c.author_display_name) || username_
                const initial = displayName[0]?.toUpperCase() ?? '?'
                const contentHtml = safeStr(c.content_html ?? c.content ?? c.body)
                const isRemote = Boolean(c.is_remote)
                const domain = (() => { try { return new URL(id).host } catch { return '' } })()
                const handle = username_ ? `@${username_}${domain ? `@${domain}` : ''}` : ''
                const replies = repliesFor(id)
                const isReplying = replyToId === id
                const threadOpen = expandedThreads.has(id)

                return (
                  <div key={id} className={depth > 0 ? 'ml-10 border-l-2 border-rule pl-4' : ''}>
                    <div className="flex gap-3 py-4 border-b border-rule last:border-b-0">
                      <Avatar size="sm" className="shrink-0 mt-0.5">{initial}</Avatar>
                      <div className="flex-1 min-w-0">
                        {/* Header row: name + handle + remote icon — timestamp right */}
                        <div className="flex items-center gap-1.5 mb-1.5">
                          <span className="text-[14px] font-medium text-ink leading-none">{displayName}</span>
                          {handle && (
                            <span className="font-mono text-[11px] text-ink-3 truncate">{handle}</span>
                          )}
                          {isRemote && (
                            <span className="text-[10px] text-steel shrink-0" title="From a connected server">◇</span>
                          )}
                          <span className="font-mono text-[11px] text-ink-3 ml-auto shrink-0">
                            {relativeTime(safeStr(c.published_at ?? c.created_at) || undefined)}
                          </span>
                        </div>

                        {/* Content */}
                        <div
                          className="text-[14px] text-ink-2 leading-relaxed [&_p]:mb-1 [&_p:last-child]:mb-0"
                          dangerouslySetInnerHTML={{ __html: contentHtml }}
                        />

                        {/* Actions */}
                        <div className="flex gap-3 mt-2">
                          {token && (
                            <button
                              onClick={() => setReplyToId(isReplying ? null : id)}
                              className="font-mono text-[11px] text-ink-3 hover:text-ink transition-colors"
                            >
                              {isReplying ? '↩ cancel' : copy.models.replyLink}
                            </button>
                          )}
                          {replies.length > 0 && (
                            <button
                              onClick={() => setExpandedThreads((prev) => {
                                const next = new Set(prev)
                                next.has(id) ? next.delete(id) : next.add(id)
                                return next
                              })}
                              className="font-mono text-[11px] text-ink-3 hover:text-ink transition-colors"
                            >
                              {threadOpen
                                ? '↑ hide thread'
                                : `${copy.models.openThread} (${replies.length})`}
                            </button>
                          )}
                        </div>

                        {/* Inline reply form */}
                        {isReplying && token && (
                          <div className="mt-3">
                            <FormModelComment
                              initialValue={`@${username_} `}
                              onSubmit={async ({ content }) => {
                                await postComment({
                                  username, slug,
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

              return topLevel.length === 0 ? (
                <p className="text-[14px] text-ink-3 italic mb-4">{copy.models.noCommentsYet}</p>
              ) : (
                <div className="mb-6">{topLevel.map((c) => renderComment(c))}</div>
              )
            })()}

            {token ? (
              <div>
                <FormModelComment
                  onSubmit={async ({ content }) => {
                    await postComment({ username, slug, body: { content }, token })
                  }}
                  disabled={commentPending}
                />
                <p className="font-mono text-[11px] text-ink-3 mt-2">
                  {copy.models.markdownSupported}
                </p>
              </div>
            ) : (
              <p className="font-mono text-[12px] text-ink-3">
                <Link href={ROUTES.signin} className="underline hover:text-ink">Sign in</Link>
                {' to comment'}
              </p>
            )}
          </section>
        </div>

        {/* ── RIGHT RAIL ──────────────────────────────────────────── */}
        <aside>
          <div className="sticky top-6 space-y-0">

            {/* ── Maker card ──────────────────────────────────────── */}
            <div className="border border-rule rounded bg-paper p-5 mb-3">
              <div className="flex gap-3.5 items-start mb-3.5">
                <Avatar size="lg" className="size-14 text-[22px] shrink-0">
                  {safeStr(actor?.name ?? actor?.preferredUsername, username)[0]?.toUpperCase()}
                </Avatar>
                <div className="flex-1 min-w-0">
                  <div className="font-serif text-[18px] font-medium leading-tight">
                    {safeStr(actor?.name ?? actor?.preferredUsername, username)}
                  </div>
                  <div className="font-mono text-[12px] text-ink-3 mt-0.5">
                    {`@${username}`}
                  </div>
                  {!!actor?.summary && (
                    <p className="text-[12.5px] text-ink-2 leading-relaxed mt-1.5 line-clamp-2">
                      {safeStr(actor.summary).replace(/<[^>]+>/g, '')}
                    </p>
                  )}
                </div>
              </div>
              {builderUsername !== username && (
                <div className="flex gap-2 mb-3.5">
                  <ButtonActorFollow
                    targetUsername={username}
                    targetActorUrl={safeStr(actor?.id) || `${baseUrl}/users/${username}`}
                    isFollowing={typeof actor?.is_following === 'boolean' ? actor.is_following : null}
                    token={token}
                    viewerUsername={builderUsername}
                  />
                  <Button variant="secondary" size="icon-sm" aria-label={copy.models.messageActor}>
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4">
                      <path d="M4 5h16v12H7l-3 3z" />
                    </svg>
                  </Button>
                </div>
              )}
              <div className="grid grid-cols-3 pt-3.5 mt-3.5 border-t border-rule-soft">
                <Stat value={safeNum(actor?.model_count)} label="Models" size="sm" />
                <Stat value={safeNum(actor?.build_count)} label="Builds" size="sm" />
                <Stat value={safeNum(actor?.follower_count)} label="Followers" size="sm" />
              </div>
            </div>

            {/* ── Pin + built CTAs ────────────────────────────────── */}
            <div className="border border-rule rounded bg-paper p-4 mb-3 space-y-3">
              {/* Pin row */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[13px] text-ink-3">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" className="text-ink-3">
                    <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
                  </svg>
                  <span>{copy.models.pinnedCount(pinCount)}</span>
                </div>
                <ButtonModelPin
                  authorUsername={username}
                  modelSlug={slug}
                  pinCount={pinCount}
                  pinned={pinned}
                  token={token}
                />
              </div>

              <Separator variant="soft" />

              {/* Like row */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[13px] text-ink-3">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill={liked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.5" className={liked ? 'text-steel' : 'text-ink-3'}>
                    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                  </svg>
                  <span>{likeCount > 0 ? `${likeCount} ${likeCount === 1 ? 'like' : 'likes'}` : 'Like'}</span>
                </div>
                <Button
                  variant={liked ? 'steel' : 'outline'}
                  size="sm"
                  onClick={() => {
                    if (!token) return
                    toggleLike({ authorUsername: username, modelSlug: slug, token, currentlyLiked: liked })
                  }}
                  disabled={!token || likePending}
                  className="text-[12px] h-7 px-3"
                >
                  {liked ? 'Liked' : 'Like'}
                </Button>
              </div>

              <Separator variant="soft" />

              {/* Bookmark row — private, local-only */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-[13px] text-ink-3">
                  <svg width="14" height="14" viewBox="0 0 24 24" fill={bookmarked ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.5" className={bookmarked ? 'text-steel' : 'text-ink-3'}>
                    <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
                  </svg>
                  <span className="text-ink-3">{bookmarked ? 'Saved (private)' : 'Save for later'}</span>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (!token) return
                    toggleBookmark({ authorUsername: username, modelSlug: slug, token, currentlyBookmarked: bookmarked })
                  }}
                  disabled={!token || bookmarkPending}
                  className="text-[12px] h-7 px-3"
                >
                  {bookmarked ? 'Saved' : 'Save'}
                </Button>
              </div>

              <Separator variant="soft" />

              {/* I built this */}
              {token && builderUsername ? (
                <Button
                  variant="steel"
                  className="w-full"
                  onClick={() => setBuiltDialogOpen(true)}
                >
                  {copy.models.iBuiltThis}
                </Button>
              ) : (
                <Button
                  variant="steel"
                  className="w-full"
                  nativeButton={false}
                  render={<Link href={ROUTES.signin} />}
                >
                  {copy.models.iBuiltThis}
                </Button>
              )}

              <p className="text-[12px] text-ink-3 text-center">
                {copy.models.builtThisDesign(buildCount)}
              </p>
            </div>

            {/* ── Files card ──────────────────────────────────────── */}
            <div className="border border-rule rounded bg-paper overflow-hidden mb-3">
              <div className="px-4 py-3 border-b border-rule-soft flex justify-between items-baseline">
                <span className="font-serif text-[15px]">Files</span>
                {modelFiles.length > 0 && (
                  <span className="font-mono text-[11px] text-ink-3">
                    {modelFiles.length} {modelFiles.length === 1 ? 'file' : 'files'}
                  </span>
                )}
              </div>
              {modelFiles.length > 0 ? (
                modelFiles.map((f, i) => {
                  const rawUrl = String(f.file_url ?? f.url ?? '')
                  const fileHref = rawUrl || undefined
                  const fname = String(f.name ?? `file-${i}`)
                  const fsize = f.file_size ?? f.size
                  return (
                    <CardModelFileRow
                      key={fname}
                      name={fname}
                      sub={String(f.format ?? f.type ?? '')}
                      size={typeof fsize === 'number' ? formatBytes(fsize) : undefined}
                      badge={String(f.role ?? f.kind ?? 'src')}
                      actionHref={fileHref}
                      downloadFilename={fname}
                      last={i === modelFiles.length - 1}
                    />
                  )
                })
              ) : downloadUrl ? (
                <CardModelFileRow
                  name={`${slug}.FCStd`}
                  sub="FreeCAD · canonical"
                  size={fileSize !== null ? formatBytes(fileSize) : undefined}
                  badge="src"
                  actionHref={downloadUrl}
                  downloadFilename={`${slug}.FCStd`}
                  last
                />
              ) : (
                <div className="px-4 py-3 text-sm text-ink-3">No files available.</div>
              )}
            </div>

            {/* ── Specifications card ─────────────────────────────── */}
            <div className="border border-rule rounded bg-paper overflow-hidden mb-3">
              <div className="px-4 py-3 border-b border-rule-soft">
                <span className="font-serif text-[15px]">{copy.models.specifications}</span>
              </div>
              <dl className="px-4 py-3 space-y-1.5 font-mono text-[12px]">
                {specBbox && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-3 uppercase text-[10px] tracking-[0.06em]">Bounding</dt>
                    <dd className="text-ink tabular-nums">
                      {specBbox.x.toFixed(1)} × {specBbox.y.toFixed(1)} × {specBbox.z.toFixed(1)} mm
                    </dd>
                  </div>
                )}
                {specVolume !== null && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-3 uppercase text-[10px] tracking-[0.06em]">Volume</dt>
                    <dd className="text-ink tabular-nums">{specVolume.toFixed(2)} cm³</dd>
                  </div>
                )}
                {specHardware && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-3 uppercase text-[10px] tracking-[0.06em]">Hardware</dt>
                    <dd className="text-ink text-right">{specHardware}</dd>
                  </div>
                )}
                {specTolerance && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-3 uppercase text-[10px] tracking-[0.06em]">Tolerance</dt>
                    <dd className="text-ink">{specTolerance}</dd>
                  </div>
                )}
                {modelVersion && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-3 uppercase text-[10px] tracking-[0.06em]">Version</dt>
                    <dd className="text-ink">{modelVersion}</dd>
                  </div>
                )}
                {publishedAt && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-3 uppercase text-[10px] tracking-[0.06em]">Published</dt>
                    <dd className="text-ink">{formatDate(publishedAt)}</dd>
                  </div>
                )}
                {modelFormat && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-3 uppercase text-[10px] tracking-[0.06em]">Format</dt>
                    <dd className="text-ink">{modelFormat}</dd>
                  </div>
                )}
                {modelLicense && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-3 uppercase text-[10px] tracking-[0.06em]">License</dt>
                    <dd className="text-ink">{modelLicense}</dd>
                  </div>
                )}
                {fileSize !== null && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-3 uppercase text-[10px] tracking-[0.06em]">Size</dt>
                    <dd className="text-ink">{formatBytes(fileSize)}</dd>
                  </div>
                )}
                {remixCount > 0 && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-3 uppercase text-[10px] tracking-[0.06em]">Remixes</dt>
                    <dd className="text-ink">{remixCount}</dd>
                  </div>
                )}
                {contentHash && (
                  <div className="flex justify-between gap-2">
                    <dt className="text-ink-3 uppercase text-[10px] tracking-[0.06em]">Hash</dt>
                    <dd className="text-ink truncate max-w-40" title={contentHash}>
                      {contentHash.slice(0, 12)}…
                    </dd>
                  </div>
                )}
              </dl>
            </div>

            {/* ── Version history card ─────────────────────────────── */}
            {versions.length > 0 && (
              <div className="border border-rule rounded bg-paper overflow-hidden mb-3">
                <div className="px-4 py-3 border-b border-rule-soft flex justify-between items-baseline">
                  <span className="font-serif text-[15px]">{copy.models.versionHistory}</span>
                  <span className="font-mono text-[11px] text-steel hover:text-steel-2 cursor-pointer">
                    {copy.models.seeAllVersions(versions.length)}
                  </span>
                </div>
                {versions.slice(0, 3).map((v, i) => (
                  <CardModelVersionRow
                    key={v.tag || i}
                    tag={v.tag}
                    note={v.note}
                    date={v.date}
                    last={i === Math.min(versions.length, 3) - 1}
                  />
                ))}
              </div>
            )}

            {/* ── Remix link ──────────────────────────────────────── */}
            {token && (
              <div className="px-0 pt-1">
                <Button
                  variant="ghost"
                  className="w-full text-ink-3"
                  nativeButton={false}
                  render={<Link href={ROUTES.remix(username, slug)} />}
                >
                  {copy.models.remixButton} →
                </Button>
              </div>
            )}

          </div>
        </aside>
      </div>

      {/* Dialog */}
      {token && builderUsername && (
        <DialogModelBuilt
          modelSlug={slug}
          modelTitle={modelName}
          modelVersion={modelVersion || undefined}
          authorUsername={username}
          token={token}
          builderUsername={builderUsername}
          open={builtDialogOpen}
          onOpenChange={setBuiltDialogOpen}
        />
      )}
    </div>
  )
}
