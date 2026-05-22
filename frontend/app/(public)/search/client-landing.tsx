// uses useState for localStorage recent searches + scope tab; useQuery for tags/makers/fresh models
"use client"

import React, { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Eyebrow } from '@/components/ui/eyebrow'
import { Avatar } from '@/components/ui/avatar'
import { CardModelSummary, CardModelSummarySkeleton } from '@/components/cards/models/summary'
import { useTagsTrending } from '@/lib/queries/feeds'
import { useFollowSuggestions } from '@/lib/queries/feeds'
import { useSearch } from '@/lib/queries/search'
import { copy } from '@/lib/copy'
import { ROUTES, INSTANCE } from '@/lib/constants'

// ---------------------------------------------------------------------------
// Static browse data
// ---------------------------------------------------------------------------
const FORMAT_ROWS = [
  { format: 'FCStd',      sub: 'FreeCAD · canonical' },
  { format: 'STEP',       sub: 'CAM-ready interchange' },
  { format: 'STL',        sub: 'binary mesh' },
  { format: 'OpenSCAD',   sub: '.scad · scripted' },
  { format: 'KiCad',      sub: 'schematic + PCB' },
  { format: 'Build123d',  sub: 'Python CAD' },
  { format: 'DXF',        sub: '2D laser, plasma' },
]

const LICENSE_ROWS = [
  { license: 'CC-BY-SA-4.0', sub: 'attribution + sharealike' },
  { license: 'CC-BY-4.0',    sub: 'attribution' },
  { license: 'CC0-1.0',      sub: 'public domain' },
  { license: 'MIT',          sub: 'permissive' },
  { license: 'GPL-3.0-only', sub: 'strong copyleft' },
  { license: 'CERN-OHL-S-2.0', sub: 'open hardware' },
  { license: 'Proprietary',  sub: 'all rights reserved' },
]

const SYNTAX_HINTS = [
  { token: 'format:fcstd',       desc: 'filter by file' },
  { token: 'license:cc-by-sa',   desc: 'filter by license' },
  { token: 'by:@leo',            desc: 'filter by maker' },
  { token: 'has:builds',         desc: 'things people have made' },
]

const SCOPE_TABS = [
  { key: 'models',      label: copy.searchLanding.scopeModels },
  { key: 'builds',      label: copy.searchLanding.scopeBuilds },
  { key: 'makers',      label: copy.searchLanding.scopeMakers },
  { key: 'collections', label: copy.searchLanding.scopeCollections },
  { key: 'tags',        label: copy.searchLanding.scopeTags },
  { key: 'comments',    label: copy.searchLanding.scopeComments },
] as const

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface RecentSearch {
  q: string
  when: string
}

interface Props {
  q: string
  onQueryChange: (q: string) => void
  onSearch: (e: React.FormEvent) => void
  initialFreshModels: unknown
}

// ---------------------------------------------------------------------------
// Recent search row
// ---------------------------------------------------------------------------
function RecentRow({ item, onClick }: { item: RecentSearch; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="w-full flex items-baseline justify-between py-2 border-b border-rule-soft last:border-0 hover:bg-paper-2 -mx-3 px-3 rounded transition-colors text-left group"
    >
      <span className="font-mono text-xs text-ink group-hover:text-ink-2 truncate flex-1 mr-4">{item.q}</span>
      <span className="font-mono text-[11px] text-ink-3 shrink-0">{item.when}</span>
    </button>
  )
}

// ---------------------------------------------------------------------------
// Browse row (format / license / tag / maker)
// ---------------------------------------------------------------------------
function BrowseRow({
  href,
  primary,
  sub,
  count,
}: {
  href: string
  primary: string
  sub?: string
  count?: number
}) {
  return (
    <Link
      href={href}
      className="flex items-baseline justify-between py-1.5 border-b border-rule-soft last:border-0 hover:bg-paper-2 -mx-2 px-2 rounded transition-colors group"
    >
      <div className="min-w-0">
        <span className="font-mono text-xs text-ink group-hover:underline">{primary}</span>
        {sub && <span className="font-mono text-[10.5px] text-ink-3 ml-1.5">{sub}</span>}
      </div>
      {count !== undefined && (
        <span className="font-mono text-[11px] text-ink-3 tabular-nums shrink-0 ml-2">{count.toLocaleString()}</span>
      )}
    </Link>
  )
}

// ---------------------------------------------------------------------------
// Column header
// ---------------------------------------------------------------------------
function ColHeader({ label, sub }: { label: string; sub: string }) {
  return (
    <div className="flex items-baseline justify-between pb-2 border-b border-rule mb-1">
      <Eyebrow>{label}</Eyebrow>
      <span className="font-mono text-[10.5px] text-ink-3">{sub}</span>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main landing component
// ---------------------------------------------------------------------------
export function SearchLandingClient({ q, onQueryChange, onSearch, initialFreshModels }: Props) {
  const router = useRouter()
  const [scope, setScope] = useState<string>('models')
  const [recentSearches, setRecentSearches] = useState<RecentSearch[]>([])

  // Load recent searches from localStorage on mount
  useEffect(() => {
    try {
      const raw = localStorage.getItem('built:recent_searches')
      if (raw) setRecentSearches(JSON.parse(raw) as RecentSearch[])
    } catch { /* localStorage unavailable */ }
  }, [])

  const clearRecent = useCallback(() => {
    setRecentSearches([])
    try { localStorage.removeItem('built:recent_searches') } catch { /* noop */ }
  }, [])

  const applyRecent = useCallback((term: string) => {
    onQueryChange(term)
    const params = new URLSearchParams()
    params.set('q', term)
    router.push(`${ROUTES.search}?${params.toString()}`)
  }, [onQueryChange, router])

  // Fresh models (client-side)
  const { data: freshData, isLoading: freshLoading } = useSearch(
    { q: '', page_size: 6 },
    { initialData: initialFreshModels },
  )

  // Tags
  const { data: tagsData } = useTagsTrending({ limit: 8 })

  // Makers
  const { data: makersData } = useFollowSuggestions({ limit: 6 })

  // Normalise fresh models
  const freshItems: unknown[] = (() => {
    const d = freshData && typeof freshData === 'object' && 'data' in (freshData as object)
      ? (freshData as { data: unknown }).data : freshData
    if (!d || typeof d !== 'object') return []
    const o = d as Record<string, unknown>
    const items = o.items ?? o.results ?? o.models
    return Array.isArray(items) ? (items as unknown[]).slice(0, 6) : []
  })()

  // Normalise tags
  const tags: Array<{ name: string; count?: number }> = (() => {
    const d = tagsData && typeof tagsData === 'object' && 'data' in (tagsData as object)
      ? (tagsData as { data: unknown }).data : tagsData
    if (!d || typeof d !== 'object') return []
    const arr = (d as Record<string, unknown>).tags ?? (d as Record<string, unknown>).trending
    if (!Array.isArray(arr)) return []
    return (arr as Array<Record<string, unknown>>).map(t => ({
      name: String(t.name ?? t.tag ?? t),
      count: typeof t.count === 'number' ? t.count : undefined,
    }))
  })()

  // Normalise makers
  const makers: Array<{ username: string; displayName?: string; modelCount?: number }> = (() => {
    const d = makersData && typeof makersData === 'object' && 'data' in (makersData as object)
      ? (makersData as { data: unknown }).data : makersData
    if (!d || typeof d !== 'object') return []
    const arr = (d as Record<string, unknown>).suggestions ?? (d as Record<string, unknown>).actors
    if (!Array.isArray(arr)) return []
    return (arr as Array<Record<string, unknown>>).map(a => ({
      username: String(a.preferredUsername ?? a.username ?? ''),
      displayName: a.name ?? a.display_name ? String(a.name ?? a.display_name) : undefined,
      modelCount: typeof a.model_count === 'number' ? a.model_count : undefined,
    }))
  })()

  return (
    <div className="container-wide pb-20">

      {/* ------------------------------------------------------------------ */}
      {/* HERO                                                                */}
      {/* ------------------------------------------------------------------ */}
      <div className="pt-12 pb-10 max-w-[680px]">
        <Eyebrow className="block mb-4">{copy.searchLanding.eyebrow}</Eyebrow>
        <h1 className="font-serif text-[58px] leading-[1.05] tracking-[-0.02em] text-ink mb-8">
          {copy.searchLanding.title1}
          <br />
          <em className="italic text-steel">{copy.searchLanding.title2}</em>
        </h1>

        {/* Search box */}
        <form onSubmit={onSearch} className="mb-3">
          <div className="flex gap-2.5 items-stretch border border-rule rounded bg-paper p-3 focus-within:border-steel focus-within:ring-1 focus-within:ring-steel transition-colors">
            <svg className="mt-[3px] shrink-0 text-ink-3" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4">
              <circle cx="11" cy="11" r="7" /><line x1="16" y1="16" x2="21" y2="21" />
            </svg>
            <input
              value={q}
              onChange={e => onQueryChange(e.target.value)}
              placeholder="Search models, makers, tags, build photos…"
              aria-label="Search"
              className="flex-1 bg-transparent font-serif text-[20px] text-ink placeholder:text-ink-3 focus-visible:outline-none"
            />
            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono text-[10.5px] text-ink-3 border border-rule rounded px-1.5 py-0.5 hidden md:block">⌘ K</span>
              <Button type="submit" size="sm" aria-label="Search">Search</Button>
            </div>
          </div>
        </form>

        {/* Syntax hints */}
        <div className="flex flex-wrap gap-x-5 gap-y-1 mb-5">
          {SYNTAX_HINTS.map(({ token, desc }) => (
            <button
              key={token}
              type="button"
              onClick={() => onQueryChange(token + ' ')}
              className="font-mono text-[11.5px] text-ink-3 hover:text-ink transition-colors"
            >
              <span className="text-ink">{token}</span>
              {' '}
              <span className="text-ink-3">· {desc}</span>
            </button>
          ))}
        </div>

        {/* Scope tabs */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="font-mono text-[11px] text-ink-3 mr-1">{copy.searchLanding.scopeLabel}</span>
          {SCOPE_TABS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              onClick={() => setScope(key)}
              aria-pressed={scope === key}
              className={`font-mono text-xs h-7 px-3 rounded border transition-colors ${
                scope === key
                  ? 'bg-ink text-paper border-ink'
                  : 'bg-paper text-ink-2 border-rule hover:border-ink hover:text-ink'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* RECENT + SAVED SEARCHES                                            */}
      {/* ------------------------------------------------------------------ */}
      <div className="grid grid-cols-2 gap-8 mb-12 border-t border-rule pt-8">
        {/* Recent searches */}
        <div>
          <div className="flex items-baseline justify-between mb-3">
            <h3 className="font-serif text-[18px] text-ink">{copy.searchLanding.recentTitle}</h3>
            {recentSearches.length > 0 && (
              <button
                type="button"
                onClick={clearRecent}
                className="font-mono text-[11px] text-ink-3 hover:text-ink transition-colors"
              >
                {copy.searchLanding.recentClear}
              </button>
            )}
          </div>
          {recentSearches.length > 0 ? (
            <div>
              {recentSearches.slice(0, 5).map((item, i) => (
                <RecentRow key={i} item={item} onClick={() => applyRecent(item.q)} />
              ))}
            </div>
          ) : (
            <p className="font-mono text-xs text-ink-3">{copy.searchLanding.noRecentSearches}</p>
          )}
        </div>

        {/* Saved searches — coming soon */}
        <div>
          <div className="flex items-baseline justify-between mb-3">
            <h3 className="font-serif text-[18px] text-ink">{copy.searchLanding.savedTitle}</h3>
            <span className="font-mono text-[11px] text-ink-3">RSS · feed</span>
          </div>
          <p className="font-mono text-xs text-ink-3">Saved searches coming soon.</p>
        </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* BROWSE BY — 4 columns                                               */}
      {/* ------------------------------------------------------------------ */}
      <div className="mb-12">
        <Eyebrow className="block mb-2">{copy.searchLanding.browseEyebrow}</Eyebrow>
        <h2 className="font-serif text-[34px] text-ink mb-6">{copy.searchLanding.browseTitle}</h2>

        <div className="grid grid-cols-4 gap-6 border-t border-rule pt-6">

          {/* Format column */}
          <div>
            <ColHeader label={copy.searchLanding.colFormat} sub={copy.searchLanding.colFormatSub} />
            {FORMAT_ROWS.map(({ format, sub }) => (
              <BrowseRow
                key={format}
                href={`${ROUTES.search}?format=${encodeURIComponent(format)}`}
                primary={format}
                sub={sub}
              />
            ))}
          </div>

          {/* License column */}
          <div>
            <ColHeader label={copy.searchLanding.colLicense} sub={copy.searchLanding.colLicenseSub} />
            {LICENSE_ROWS.map(({ license, sub }) => (
              <BrowseRow
                key={license}
                href={`${ROUTES.search}?license=${encodeURIComponent(license)}`}
                primary={license}
                sub={sub}
              />
            ))}
          </div>

          {/* Subject column (tags) */}
          <div>
            <ColHeader label={copy.searchLanding.colSubject} sub={copy.searchLanding.colSubjectSub} />
            {tags.length > 0 ? (
              tags.map(({ name, count }) => (
                <BrowseRow
                  key={name}
                  href={`${ROUTES.search}?q=${encodeURIComponent('#' + name)}`}
                  primary={`#${name}`}
                  count={count}
                />
              ))
            ) : (
              // Skeleton rows while loading
              Array.from({ length: 7 }).map((_, i) => (
                <div key={i} className="py-1.5 border-b border-rule-soft last:border-0">
                  <div className="h-3 w-24 bg-paper-2 rounded animate-pulse" />
                </div>
              ))
            )}
          </div>

          {/* Maker column */}
          <div>
            <ColHeader label={copy.searchLanding.colMaker} sub={copy.searchLanding.colMakerSub} />
            {makers.length > 0 ? (
              makers.map(({ username, displayName, modelCount }) => (
                <Link
                  key={username}
                  href={ROUTES.actorProfile(username)}
                  className="flex items-center gap-2 py-1.5 border-b border-rule-soft last:border-0 hover:bg-paper-2 -mx-2 px-2 rounded transition-colors group"
                >
                  <Avatar size="xs" className="size-5 text-[9px] shrink-0">
                    {(displayName ?? username)[0]?.toUpperCase() ?? '?'}
                  </Avatar>
                  <div className="min-w-0 flex-1">
                    <p className="font-mono text-xs text-ink truncate group-hover:underline">
                      {displayName ?? username}
                    </p>
                    <p className="font-mono text-[10.5px] text-ink-3 truncate">
                      @{username}
                      {username.includes('@') ? '' : `@${INSTANCE.domain}`}
                    </p>
                  </div>
                  {modelCount !== undefined && (
                    <span className="font-mono text-[11px] text-ink-3 tabular-nums shrink-0">{modelCount}</span>
                  )}
                </Link>
              ))
            ) : (
              Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex items-center gap-2 py-1.5 border-b border-rule-soft last:border-0 animate-pulse">
                  <div className="size-5 rounded-full bg-paper-2 shrink-0" />
                  <div className="h-3 w-28 bg-paper-2 rounded" />
                </div>
              ))
            )}
          </div>

        </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* FRESH IN THE INDEX                                                  */}
      {/* ------------------------------------------------------------------ */}
      <div className="mb-12">
        <div className="flex items-baseline justify-between mb-1">
          <Eyebrow>{copy.searchLanding.freshEyebrow}</Eyebrow>
          <Link
            href={ROUTES.search}
            className="font-mono text-[11px] text-ink-3 hover:text-ink transition-colors"
          >
            {copy.searchLanding.freshAll}
          </Link>
        </div>
        <h2 className="font-serif text-[28px] text-ink mb-5">{copy.searchLanding.freshTitle}</h2>

        {freshLoading && !freshData ? (
          <div className="grid grid-cols-6 gap-3">
            {Array.from({ length: 6 }).map((_, i) => <CardModelSummarySkeleton key={i} />)}
          </div>
        ) : freshItems.length > 0 ? (
          <div className="grid grid-cols-6 gap-3">
            {freshItems.map((model, i) => (
              <CardModelSummary key={i} model={model as Record<string, unknown>} />
            ))}
          </div>
        ) : (
          <p className="font-mono text-xs text-ink-3">No models yet.</p>
        )}
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* BOTTOM 2-col                                                        */}
      {/* ------------------------------------------------------------------ */}
      <div className="grid grid-cols-2 gap-8 pt-8 border-t border-rule">
        {/* Ask the commons */}
        <div className="rounded border border-rule bg-paper p-6">
          <Eyebrow className="block mb-2">{copy.searchLanding.askEyebrow}</Eyebrow>
          <h3 className="font-serif text-[22px] text-ink mb-3">{copy.searchLanding.askTitle}</h3>
          <p className="font-mono text-xs text-ink-3 leading-relaxed mb-5">{copy.searchLanding.askBody}</p>
          <div className="flex items-center gap-4">
            <Button size="sm" aria-label={copy.searchLanding.askCta}>{copy.searchLanding.askCta}</Button>
            <span className="font-mono text-xs text-ink-3">Browse open requests · 47 →</span>
          </div>
        </div>

        {/* About this index */}
        <div className="p-6">
          <Eyebrow className="block mb-2">{copy.searchLanding.aboutEyebrow}</Eyebrow>
          <p className="font-mono text-xs text-ink-3 leading-relaxed">{copy.searchLanding.aboutBody}</p>
        </div>
      </div>

    </div>
  )
}
