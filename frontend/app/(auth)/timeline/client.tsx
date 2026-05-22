// use client: useState for active timeline tab, TanStack Query hooks
"use client"

import { useState, useRef, useLayoutEffect } from 'react'
import dynamic from 'next/dynamic'
import Image from 'next/image'

const DialogModelBuilt = dynamic(
  () => import('@/components/dialogs/models/built').then((m) => ({ default: m.DialogModelBuilt })),
  { ssr: false },
)
import { NavGroup, NavLink } from '@/components/layouts/nav-link'
import { CardActivityPost } from '@/components/cards/activity/post-card'
import { CardActivityFollow } from '@/components/cards/activity/follow-card'
import { CardActivityBoost } from '@/components/cards/activity/boost-card'
import { CardActivityComment } from '@/components/cards/activity/comment-activity-card'
import { CardActivityCollectionAdd } from '@/components/cards/activity/collection-add-card'
import { CardActivityNote } from '@/components/cards/activity/note-card'
import { Eyebrow } from '@/components/ui/eyebrow'
import { Button } from '@/components/ui/button'
import { ButtonActorFollow } from '@/components/buttons/actors/follow'
import { PostComposer } from '@/components/cards/activity/post-composer'
import { FormModelComment } from '@/components/forms/models/comment'
import { ActorBuildsWidget } from '@/components/cards/actors/builds-widget'
import { useTimelineFeed, type TimelineItem, type TimelineTab, normalizeItems } from '@/lib/queries/timeline'
import { useFollowSuggestions, useTagsTrending } from '@/lib/queries/feeds'
import { useLikeModel, usePinModel, useBoostModel, usePostComment } from '@/lib/queries/models'
import { useQueryClient } from '@tanstack/react-query'
import { ROUTES, INSTANCE } from '@/lib/constants'
import { baseUrl, createNote, postObjectComment } from '@/lib/sdk'

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function relativeTime(iso: string): string {
  try {
    const diffMs = Date.now() - new Date(iso).getTime()
    const mins = Math.floor(diffMs / 60000)
    if (mins < 60) return `${mins}m ago`
    const hours = Math.floor(mins / 60)
    if (hours < 24) return `${hours}h ago`
    const days = Math.floor(hours / 24)
    if (days < 7) return `${days}d ago`
    return new Date(iso).toLocaleDateString('en', { month: 'short', day: 'numeric' })
  } catch {
    return ''
  }
}

// normalizeItems is imported from lib/queries/timeline

// ---------------------------------------------------------------------------
// Skeleton
// ---------------------------------------------------------------------------

function TimelineSkeleton() {
  return (
    <div className="space-y-0">
      {[0, 1, 2, 3].map((i) => (
        <div key={i} className="py-6 border-b border-rule-soft animate-pulse">
          <div className="flex items-center gap-2.5 mb-3">
            <div className="size-9 rounded-full bg-paper-2 shrink-0" />
            <div className="flex-1 space-y-1.5">
              <div className="h-3 w-32 bg-paper-2 rounded" />
              <div className="h-3 w-48 bg-paper-2 rounded" />
            </div>
          </div>
          <div className="space-y-2">
            <div className="h-4 w-full bg-paper-2 rounded" />
            <div className="h-4 w-3/4 bg-paper-2 rounded" />
          </div>
        </div>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Activity feed item
// ---------------------------------------------------------------------------

function ActivityFeedItem({ item, token, builderUsername, acceptPending, flushNow }: { item: TimelineItem; token?: string; builderUsername?: string; acceptPending?: () => void; flushNow?: () => void }) {
  const [builtOpen, setBuiltOpen] = useState(false)
  const [liked, setLiked] = useState(() => Boolean(item.liked_by_viewer))
  const [boosted, setBoosted] = useState(() => Boolean(item.boosted_by_viewer))
  const [pinned, setPinned] = useState(() => Boolean(item.pinned_by_viewer))
  const [replyOpen, setReplyOpen] = useState(false)
  const [replyPosted, setReplyPosted] = useState(false)
  const [shareCopied, setShareCopied] = useState(false)

  const queryClient = useQueryClient()
  const { mutate: likeModel, isPending: isLikePending } = useLikeModel()
  const { mutate: pinModel, isPending: isPinPending } = usePinModel()
  const { mutate: boostModel, isPending: isBoostPending } = useBoostModel()
  const { mutateAsync: postComment, isPending: isCommentPending } = usePostComment()

  const username = item.actor_username
  const initial = (item.actor_display_name || username)[0]?.toUpperCase() ?? '?'
  const isRemote = Boolean(item.is_remote)
  const when = item.published_at ? relativeTime(item.published_at) : ''

  // model_author_username: who published the model (may differ from actor_username for builds)
  const modelAuthor = item.model_author_username ?? username

  // Extract UUID from AP URI for the unified /objects/{id}/comments endpoint.
  // Models use /users/{u}/{s}, builds use /activities/{uuid}, notes use /objects/{uuid}.
  const replyObjectId = (
    item.note_id?.split('/activities/')[1]
    ?? item.note_id?.split('/objects/')[1]
    ?? null
  )

  // ── Shared action handlers ─────────────────────────────────────────────────
  const handleLike = token && item.model_slug ? () => {
    likeModel({
      authorUsername: modelAuthor,
      modelSlug: item.model_slug,
      token,
      currentlyLiked: liked,
    }, {
      onSuccess: () => setLiked((v) => !v),
    })
  } : undefined

  const handleBoost = token && item.model_slug ? () => {
    boostModel({ authorUsername: modelAuthor, modelSlug: item.model_slug, token }, {
      onSuccess: () => setBoosted(true),
    })
  } : undefined

  const handlePin = token && item.model_slug ? () => {
    const currentlyPinned = pinned
    pinModel({ authorUsername: modelAuthor, modelSlug: item.model_slug, token, currentlyPinned }, {
      onSuccess: () => setPinned(!currentlyPinned),
    })
  } : undefined

  const handleShare = item.model_slug ? () => {
    void navigator.clipboard.writeText(
      `${window.location.origin}/${modelAuthor}/${item.model_slug}`
    ).then(() => {
      setShareCopied(true)
      setTimeout(() => setShareCopied(false), 2000)
    })
  } : undefined

  const actionProps = {
    onReply: () => setReplyOpen((v) => !v),
    onBoost: handleBoost,
    onPin: handlePin,
    onLike: handleLike,
    onShare: handleShare,
    liked,
    boosted,
    pinned,
    isPinPending,
    isLikePending,
    isBoostPending,
    shareCopied,
  }

  // ── Route secondary activity types ────────────────────────────────────────
  if (item.type === 'follow') {
    return (
      <CardActivityFollow
        handle={`@${username}`}
        avatar={initial}
        remote={isRemote}
        when={when}
        targetUsername={item.target_username}
        targetDisplayName={item.target_display_name}
      />
    )
  }

  if (item.type === 'boost' || item.type === 'announce') {
    return (
      <CardActivityBoost
        handle={`@${username}`}
        avatar={initial}
        remote={isRemote}
        when={when}
        boostedUsername={item.boosted_actor_username}
        boostedModelSlug={item.boosted_model_slug}
        boostedModelTitle={item.model_title}
        boostedModelFormat={item.model_format}
      />
    )
  }

  // Notes (status posts) → kind="said" for large serif display + action bar
  if (item.type === 'note') {
    const noteInlineComments = item.inline_comments?.map(c => ({
      id: c.id,
      handle: `@${c.author_username}`,
      when: relativeTime(c.published_at),
      body: c.content_html.replace(/<[^>]+>/g, ''),
      remote: c.is_remote,
    }))
    return (
      <>
        <CardActivityPost
          kind="said"
          handle={`@${username}`}
          displayName={item.actor_display_name || undefined}
          avatar={initial}
          remote={isRemote}
          when={when}
          note={item.comment_content?.replace(/<[^>]+>/g, '') ?? ''}
          inlineComments={noteInlineComments}
          {...actionProps}
        />
        {/* Inline reply composer — for notes, use unified /objects/ endpoint if available */}
        {replyOpen && token && builderUsername && (
          <div className="pl-11 pb-4 -mt-2 border-b border-rule-soft">
            {replyPosted ? (
              <p className="font-mono text-[12px] text-ink-3 py-2">Reply posted.</p>
            ) : (
              <FormModelComment
                initialValue={`@${username} `}
                onSubmit={async ({ content }) => {
                  if (replyObjectId && token) {
                    await postObjectComment(replyObjectId, content, token)
                  } else {
                    await createNote(builderUsername, content, token)
                  }
                  setReplyPosted(true)
                  setReplyOpen(false)
                  flushNow?.()
                  setTimeout(() => setReplyPosted(false), 3000)
                }}
                disabled={isCommentPending}
              />
            )}
          </div>
        )}
      </>
    )
  }

  if (item.type === 'comment') {
    return (
      <CardActivityComment
        handle={`@${username}`}
        avatar={initial}
        remote={isRemote}
        when={when}
        commentContent={item.comment_content}
        modelSlug={item.model_slug}
        modelTitle={item.model_title}
        modelUsername={item.model_author_username ?? item.actor_username}
      />
    )
  }

  if (item.type === 'collection_add') {
    return (
      <CardActivityCollectionAdd
        handle={`@${username}`}
        avatar={initial}
        remote={isRemote}
        when={when}
        collectionSlug={item.collection_slug}
        collectionName={item.collection_name}
        collectionOwnerUsername={item.collection_owner_username ?? username}
        modelTitle={item.model_title}
      />
    )
  }

  // ── Default: model / build / remix ─────────────────────────────────────────
  const kind: 'buildActivity' | 'published' | 'remixActivity' =
    item.type === 'build' ? 'buildActivity' :
    item.type === 'remix' ? 'remixActivity' :
    'published'

  const thumbSrc = item.model_thumbnail_url ? String(item.model_thumbnail_url) : null
  const thumb = thumbSrc ? (
    <Image
      src={thumbSrc}
      alt={item.model_title}
      width={200}
      height={160}
      unoptimized
      className="w-full h-full object-contain"
    />
  ) : undefined

  // Build lineage for remix activities from derived_from_url
  const lineage = (() => {
    if (kind !== 'remixActivity') return undefined
    const nodes = []
    // Ancestor: parse from derived_from_url
    if (item.derived_from_url) {
      const m = String(item.derived_from_url).match(/\/users\/([^/]+)\/([^/]+)/)
      if (m) {
        nodes.push({
          role: 'ancestor' as const,
          title: m[2].replace(/-/g, ' '),
          maker: `@${m[1]}`,
          label: undefined,
          url: `/${m[1]}/${m[2]}`,
        })
      }
    }
    // Current model
    if (item.model_title) {
      nodes.push({
        role: 'current' as const,
        title: item.model_title,
        maker: `@${modelAuthor}`,
        label: undefined,
        url: item.model_slug ? `/${modelAuthor}/${item.model_slug}` : undefined,
        remote: isRemote,
      })
    }
    return nodes.length > 0 ? nodes : undefined
  })()

  const modelUrl = item.model_slug ? `/${modelAuthor}/${item.model_slug}` : undefined

  const cardInlineComments = item.inline_comments?.map(c => ({
    id: c.id,
    handle: `@${c.author_username}`,
    when: relativeTime(c.published_at),
    body: c.content_html.replace(/<[^>]+>/g, ''),
    remote: c.is_remote,
  }))

  return (
    <>
    <CardActivityPost
      kind={kind}
      handle={`@${username}`}
      displayName={item.actor_display_name || undefined}
      avatar={initial}
      remote={isRemote}
      when={when}
      // Build: notes above photo; published/remix: no note from timeline yet
      note={kind === 'buildActivity' ? (item.build_notes ?? undefined) : undefined}
      photoSurface={kind === 'buildActivity' ? 'workbench' : undefined}
      photoUrl={kind === 'buildActivity' ? (item.build_photo_url ?? null) : null}
      model={{
        title: item.model_title,
        maker: `@${modelAuthor}`,
        format: item.model_format,
        license: item.model_license,
        machine: item.build_machine ?? undefined,
        material: item.build_material ?? undefined,
        thumb: kind !== 'buildActivity' ? thumb : undefined,
        url: modelUrl,
        onBuilt: token && item.model_slug ? () => setBuiltOpen(true) : undefined,
      }}
      lineage={lineage}
      inlineComments={cardInlineComments}
      {...actionProps}
    />

    {/* Inline reply composer */}
    {replyOpen && token && (item.model_slug || replyObjectId) && (
      <div className="pl-11 pb-4 -mt-2 border-b border-rule-soft">
        {replyPosted ? (
          <p className="font-mono text-[12px] text-ink-3 py-2">Comment posted.</p>
        ) : (
          <FormModelComment
            onSubmit={async ({ content }) => {
              if (replyObjectId && token) {
                // Build cards: use unified /objects/{id}/comments endpoint
                await postObjectComment(replyObjectId, content, token)
              } else if (item.model_slug && token) {
                // Model/remix cards: use existing /users/{author}/{slug}/comments endpoint
                await postComment({
                  username: modelAuthor,
                  slug: item.model_slug,
                  body: { content, in_reply_to_id: null },
                  token,
                })
              }
              setReplyPosted(true)
              setReplyOpen(false)
              // Immediate flush: refetch + bypass diff so comment appears instantly
              flushNow?.()
              setTimeout(() => setReplyPosted(false), 3000)
            }}
            disabled={isCommentPending}
          />
        )}
      </div>
    )}

    {token && item.model_slug && builderUsername && (
      <DialogModelBuilt
        open={builtOpen}
        onOpenChange={setBuiltOpen}
        modelSlug={item.model_slug}
        authorUsername={username}
        token={token}
        builderUsername={builderUsername}
      />
    )}
  </>
  )
}

// ---------------------------------------------------------------------------
// Main client component
// ---------------------------------------------------------------------------

interface Props {
  actorUsername: string
  initialOutbox: unknown
  token?: string
}

export function TimelineClient({ actorUsername, initialOutbox, token }: Props) {
  const [tab, setTab] = useState<TimelineTab>('home')
  const feedRef = useRef<HTMLDivElement>(null)
  const prevItemCountRef = useRef(0)

  const {
    items,
    pendingCount,
    acceptPending,
    flushNow,
    isLoading,
    isError,
    refetch,
  } = useTimelineFeed(tab, actorUsername)

  // Preserve scroll position when new items are prepended via acceptPending.
  // If the user is scrolled below the top, shift their position down by the
  // height of the newly added nodes so the viewport stays anchored.
  useLayoutEffect(() => {
    const added = items.length - prevItemCountRef.current
    if (added > 0 && prevItemCountRef.current > 0 && window.scrollY > 50 && feedRef.current) {
      // Estimate: each card is roughly 140px average. Exact measurement would
      // require a ResizeObserver on the new nodes — this heuristic is sufficient.
      window.scrollBy({ top: added * 140, behavior: 'instant' })
    }
    prevItemCountRef.current = items.length
  }, [items.length])

  const { data: suggestionsData } = useFollowSuggestions()
  const { data: tagsData } = useTagsTrending()

  // Suggestions
  const suggestions = (() => {
    const d = suggestionsData && typeof suggestionsData === 'object' && 'data' in (suggestionsData as object)
      ? (suggestionsData as { data: unknown }).data : suggestionsData
    if (!d || typeof d !== 'object') return []
    const arr = (d as Record<string, unknown>).suggestions ?? (d as Record<string, unknown>).actors
    return Array.isArray(arr) ? arr as Array<Record<string, unknown>> : []
  })()

  // Trending tags
  const tags = (() => {
    const d = tagsData && typeof tagsData === 'object' && 'data' in (tagsData as object)
      ? (tagsData as { data: unknown }).data : tagsData
    if (!d || typeof d !== 'object') return []
    const arr = (d as Record<string, unknown>).tags ?? (d as Record<string, unknown>).trending
    return Array.isArray(arr) ? arr as Array<Record<string, unknown>> : []
  })()

  const tabLabel = tab === 'home' ? 'Home' : tab === 'local' ? 'Local' : 'Network'

  return (
    <div className="container-page py-7 grid grid-cols-[220px_1fr_280px] gap-8">

      {/* LEFT RAIL */}
      <aside className="space-y-6">
        <NavGroup label="Timelines">
          <NavLink active={tab === 'home'} label="Home" sub="following"
            href="#" onClick={() => setTab('home')} />
          <NavLink active={tab === 'local'} label="Local" sub={INSTANCE.domain}
            href="#" onClick={() => setTab('local')} />
          <NavLink active={tab === 'federated'} label="Network" sub="everything we see"
            href="#" onClick={() => setTab('federated')} />
        </NavGroup>

        <NavGroup label="You">
          <NavLink label="Your profile" href={actorUsername ? ROUTES.actorProfile(`@${actorUsername}`) : '#'} />
          <NavLink label="Pinned" href={actorUsername ? `/${actorUsername}` : ROUTES.home} />
          <NavLink label="Notifications" href={ROUTES.notifications} />
        </NavGroup>
      </aside>

      {/* CENTER FEED */}
      <main>
        <header className="flex items-baseline gap-3 pb-4 border-b border-rule mb-6">
          <h1 className="text-sidebar-h">{tabLabel}</h1>
          <nav className="flex gap-4 ml-3">
            {(['home', 'local', 'federated'] as TimelineTab[]).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={
                  t === tab
                    ? 'text-sm font-medium text-ink'
                    : 'text-sm text-ink-3 hover:text-ink transition-colors'
                }
              >
                {t === 'home' ? 'Home' : t === 'local' ? 'Local' : 'Federated'}
              </button>
            ))}
          </nav>
          <span className="font-mono text-xs text-ink-3 ml-auto">newest first</span>
        </header>

        <PostComposer token={token} actorUsername={actorUsername} onPosted={flushNow} />

        {/* ── New-items banner — appears when background poll finds new content ── */}
        {pendingCount > 0 && (
          <button
            onClick={acceptPending}
            className="w-full mb-3 py-2 font-mono text-[12px] text-steel border border-steel/30 rounded bg-steel/5 hover:bg-steel/10 transition-colors sticky top-15.5 z-10 backdrop-blur"
          >
            ↑ {pendingCount} new {pendingCount === 1 ? 'item' : 'items'} — click to show
          </button>
        )}

        {isLoading && items.length === 0 && <TimelineSkeleton />}

        {isError && (
          <div className="py-12 text-center space-y-4">
            <p className="text-sm text-ink-3 font-mono">Could not load timeline.</p>
            <Button variant="secondary" size="sm" onClick={() => void refetch()}>Try again</Button>
          </div>
        )}

        {!isLoading && !isError && items.length === 0 && (
          <div className="py-16 text-center space-y-3">
            <p className="font-serif text-[20px] text-ink">Nothing here yet</p>
            <p className="text-sm text-ink-3">
              {tab === 'home'
                ? 'Follow makers to see their activity here.'
                : tab === 'local'
                ? 'No local activity yet.'
                : 'No network activity yet.'}
            </p>
          </div>
        )}

        <div ref={feedRef}>
          {items.map((item, idx) => (
            <ActivityFeedItem key={`${item.actor_username}-${item.model_slug}-${idx}`} item={item} token={token} builderUsername={actorUsername} acceptPending={acceptPending} flushNow={flushNow} />
          ))}
        </div>
      </main>

      {/* RIGHT RAIL */}
      <aside className="space-y-4">
        <div className="border border-rule rounded bg-paper">
          <header className="px-4 py-3 border-b border-rule-soft">
            <Eyebrow>People who make things</Eyebrow>
          </header>
          {suggestions.length > 0 ? (
            <ul className="divide-y divide-rule-soft">
              {suggestions.slice(0, 5).map((s, i) => {
                const sugUsername = String(s.preferredUsername ?? s.username ?? '')
                const sugActorUrl = String(s.id ?? s.url ?? `${baseUrl}/users/${sugUsername}`)
                return (
                  <li key={i} className="px-4 py-3 flex items-center gap-2.5">
                    <div className="size-7 rounded-full bg-paper-2 flex items-center justify-center font-mono text-[11px] text-ink-3 shrink-0">
                      {sugUsername[0]?.toUpperCase() ?? '?'}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{String(s.name ?? s.display_name ?? s.preferredUsername ?? '')}</p>
                      <p className="font-mono text-[11px] text-ink-3 truncate">@{sugUsername}</p>
                    </div>
                    <ButtonActorFollow
                      targetUsername={sugUsername}
                      targetActorUrl={sugActorUrl}
                      isFollowing={typeof s.is_following === 'boolean' ? s.is_following : null}
                      token={token}
                      viewerUsername={actorUsername}
                    />
                  </li>
                )
              })}
            </ul>
          ) : (
            <div className="px-4 py-6 text-center font-mono text-xs text-ink-3">No suggestions yet.</div>
          )}
        </div>

        {actorUsername && (
          <ActorBuildsWidget username={actorUsername} />
        )}

        {tags.length > 0 && (
          <div className="border border-rule rounded bg-paper p-4">
            <Eyebrow className="block mb-3">Trending tags</Eyebrow>
            <ul className="space-y-1.5">
              {tags.slice(0, 8).map((t, i) => (
                <li key={i} className="flex items-baseline justify-between">
                  <span className="font-mono text-xs text-ink-2">#{String(t.name ?? t.tag ?? t)}</span>
                  {typeof t.count === 'number' && (
                    <span className="font-mono text-[11px] text-ink-3">+{t.count}</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </aside>
    </div>
  )
}
