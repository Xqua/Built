// use client: needs useState for search input, filter state, view toggle, and onChange/onSubmit handlers
"use client"

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useSearch } from '@/lib/queries/search'
import type { SearchType } from '@/lib/queries/search'
import { CardModelSummary, CardModelSummarySkeleton } from '@/components/cards/models/summary'
import { Button } from '@/components/ui/button'
import { Eyebrow } from '@/components/ui/eyebrow'
import { AppliedChip } from '@/components/ui/filter-chip'
import { FilterGroup, FilterRow, FilterToggle, ViewToggle } from '@/components/sheets/search/filters'
import { SearchLandingClient } from './client-landing'
import Image from 'next/image'
import { ROUTES, MODEL_FORMATS, SPDX_COMMON } from '@/lib/constants'
import { copy } from '@/lib/copy'

interface Props {
  query: string
  format?: string
  license?: string
  initialResults: unknown
  initialFreshModels?: unknown
}

type ScopeTab = 'models' | 'builds' | 'makers' | 'collections' | 'tags'

const SCOPE_TO_TYPE: Record<ScopeTab, SearchType> = {
  models: 'model',
  builds: 'build',
  makers: 'actor',
  collections: 'collection',
  tags: 'tag',
}

function extractItems(results: unknown): unknown[] {
  if (!results || typeof results !== 'object') return []
  const r = results as Record<string, unknown>
  const items = r.items ?? r.results ?? r.models
  if (Array.isArray(items)) return items as unknown[]
  return []
}

function extractTotal(results: unknown): number | null {
  if (!results || typeof results !== 'object') return null
  const r = results as Record<string, unknown>
  const total = r.total ?? r.count
  return typeof total === 'number' ? total : null
}

// ── per-type result card renderers ─────────────────────────────────────────

function MakerCard({ item }: { item: Record<string, unknown> }) {
  const username = item.username as string
  const displayName = item.display_name as string
  const bio = item.bio as string | null
  const avatarUrl = typeof item.avatar_url === 'string' && item.avatar_url ? item.avatar_url : null
  return (
    <a href={`/${username}`} className="flex items-start gap-3 p-4 border border-rule rounded bg-paper hover:border-steel transition-colors">
      {avatarUrl ? (
        <div className="relative size-10 rounded-full overflow-hidden shrink-0">
          <Image src={avatarUrl} alt={displayName} fill unoptimized className="object-cover" sizes="40px" />
        </div>
      ) : (
        <div className="w-10 h-10 rounded-full bg-rule flex-shrink-0 flex items-center justify-center font-mono text-[13px] text-ink-3">
          {username.slice(0, 2).toUpperCase()}
        </div>
      )}
      <div className="min-w-0">
        <p className="font-sans font-semibold text-[14px] text-ink truncate">{displayName}</p>
        <p className="font-mono text-[12px] text-ink-3">@{username}</p>
        {bio && <p className="font-sans text-[13px] text-ink-2 mt-1 line-clamp-2">{bio}</p>}
      </div>
    </a>
  )
}

function BuildCard({ item }: { item: Record<string, unknown> }) {
  const modelTitle = item.model_title as string
  const modelUrl = item.model_url as string
  const builderName = item.builder_display_name as string
  const builderUsername = item.builder_username as string
  const material = item.material as string | null
  const machine = item.machine as string | null
  const notes = item.notes as string | null
  const photoUrl = typeof item.photo_url === 'string' && item.photo_url ? item.photo_url : null
  return (
    <a href={modelUrl} className="border border-rule rounded bg-paper overflow-hidden hover:border-steel transition-colors block">
      {photoUrl ? (
        <div className="relative aspect-4/3 bg-rule overflow-hidden">
          <Image src={photoUrl} alt={modelTitle} fill unoptimized className="object-cover" sizes="(min-width: 640px) 33vw, 100vw" />
        </div>
      ) : (
        <div className="aspect-[4/3] bg-rule flex items-center justify-center">
          <span className="font-mono text-[11px] text-ink-4">no photo</span>
        </div>
      )}
      <div className="p-3">
        <p className="font-sans font-semibold text-[13px] text-ink truncate">{modelTitle}</p>
        <p className="font-mono text-[11px] text-ink-3 mt-0.5">built by @{builderUsername} · {builderName}</p>
        <div className="flex flex-wrap gap-1.5 mt-2">
          {material && <span className="font-mono text-[11px] bg-rule px-2 py-0.5 rounded">{material}</span>}
          {machine && <span className="font-mono text-[11px] bg-rule px-2 py-0.5 rounded">{machine}</span>}
        </div>
        {notes && <p className="font-sans text-[12px] text-ink-3 mt-1.5 line-clamp-2">{notes}</p>}
      </div>
    </a>
  )
}

function CollectionCard({ item }: { item: Record<string, unknown> }) {
  const id = item.id as string
  const name = item.name as string
  const description = item.description as string
  const ownerUsername = item.owner_username as string
  const modelCount = item.model_count as number
  return (
    <a href={id} className="border border-rule rounded bg-paper p-4 hover:border-steel transition-colors block">
      <p className="font-sans font-semibold text-[14px] text-ink">{name}</p>
      <p className="font-mono text-[11px] text-ink-3 mt-0.5">by @{ownerUsername} · {modelCount} model{modelCount !== 1 ? 's' : ''}</p>
      {description && <p className="font-sans text-[13px] text-ink-2 mt-1.5 line-clamp-2">{description}</p>}
    </a>
  )
}

function TagRow({ item }: { item: Record<string, unknown> }) {
  const name = item.name as string
  const modelCount = item.model_count as number
  return (
    <a
      href={`${ROUTES.search}?q=${encodeURIComponent(name)}`}
      className="flex items-center justify-between px-4 py-2.5 border border-rule rounded bg-paper hover:border-steel transition-colors"
    >
      <span className="font-mono text-[13px] text-ink">#{name}</span>
      <span className="font-mono text-[11px] text-ink-3">{modelCount.toLocaleString()} model{modelCount !== 1 ? 's' : ''}</span>
    </a>
  )
}

export function SearchClient({ query: initialQuery, format: initialFormat, license: initialLicense, initialResults, initialFreshModels }: Props) {
  const router = useRouter()

  const [q, setQ] = useState(initialQuery)
  const [formats, setFormats] = useState<string[]>(initialFormat ? [initialFormat] : [])
  const [licenses, setLicenses] = useState<string[]>(initialLicense ? [initialLicense] : [])
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid')
  const [isParametric, setIsParametric] = useState(false)
  const [isHasBuilds, setIsHasBuilds] = useState(false)
  const [isHasRemixes, setIsHasRemixes] = useState(false)
  const [sort, setSort] = useState('recent')
  const [scope, setScope] = useState<ScopeTab>('models')
  // Only show results after an explicit submit — not on every keystroke
  const [submitted, setSubmitted] = useState(initialQuery.length > 0)

  useEffect(() => { setQ(initialQuery) }, [initialQuery])
  useEffect(() => { setSubmitted(initialQuery.length > 0) }, [initialQuery])
  useEffect(() => { setFormats(initialFormat ? [initialFormat] : []) }, [initialFormat])
  useEffect(() => { setLicenses(initialLicense ? [initialLicense] : []) }, [initialLicense])

  function toggleFormat(f: string) {
    setFormats(prev => prev.includes(f) ? prev.filter(x => x !== f) : [...prev, f])
  }
  function toggleLicense(l: string) {
    setLicenses(prev => prev.includes(l) ? prev.filter(x => x !== l) : [...prev, l])
  }

  const currentType = SCOPE_TO_TYPE[scope]

  const { data: resultsData, isLoading, isFetching } = useSearch(
    {
      q,
      type: currentType,
      formats: scope === 'models' ? formats : undefined,
      licenses: scope === 'models' ? licenses : undefined,
      page_size: 20,
      parametric: scope === 'models' ? (isParametric || undefined) : undefined,
      has_builds: scope === 'models' ? (isHasBuilds || undefined) : undefined,
      has_remixes: scope === 'models' ? (isHasRemixes || undefined) : undefined,
    },
    { initialData: q === initialQuery && scope === 'models' && formats.length === 0 && licenses.length === 0 ? initialResults : undefined },
  )

  const results =
    resultsData && typeof resultsData === 'object' && 'data' in (resultsData as object)
      ? (resultsData as { data: unknown }).data
      : resultsData

  const items = extractItems(results)
  const total = extractTotal(results)

  function handleSearch(e: React.FormEvent) {
    e.preventDefault()
    if (!q.trim()) return
    setSubmitted(true)
    const params = new URLSearchParams()
    params.set('q', q.trim())
    formats.forEach(f => params.append('format', f))
    licenses.forEach(l => params.append('license', l))
    router.push(`${ROUTES.search}?${params.toString()}`)
  }

  function handleClearFilters() {
    setFormats([])
    setLicenses([])
    const params = new URLSearchParams()
    if (q) params.set('q', q)
    router.push(`${ROUTES.search}?${params.toString()}`)
  }

  function handleSortChange(e: React.ChangeEvent<HTMLSelectElement>) {
    setSort(e.target.value)
    const params = new URLSearchParams()
    if (q) params.set('q', q)
    formats.forEach(f => params.append('format', f))
    licenses.forEach(l => params.append('license', l))
    if (e.target.value !== 'recent') params.set('sort', e.target.value)
    router.push(`${ROUTES.search}?${params.toString()}`)
  }

  const hasActiveFilters = formats.length > 0 || licenses.length > 0
  const showResults = submitted
  const showEmpty = showResults && !isLoading && items.length === 0

  // Not yet submitted → show the search landing page
  if (!showResults) {
    return (
      <SearchLandingClient
        q={q}
        onQueryChange={setQ}
        onSearch={handleSearch}
        initialFreshModels={initialFreshModels ?? null}
      />
    )
  }

  return (
    <div className="container-wide pb-20">
      {/* Search masthead */}
      <div className="pt-[44px] pb-6">
        <Eyebrow className="block mb-3">{copy.search.eyebrow}</Eyebrow>
        <form onSubmit={handleSearch} className="flex gap-2.5 items-stretch mb-4">
          <div className="flex-1 relative flex items-center">
            <svg className="absolute left-[18px] text-ink-3 pointer-events-none" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.4">
              <circle cx="11" cy="11" r="7" /><line x1="16" y1="16" x2="21" y2="21" />
            </svg>
            <input
              value={q}
              onChange={e => setQ(e.target.value)}
              placeholder={copy.search.placeholder}
              className="w-full h-[56px] pl-[50px] pr-4 border border-rule bg-paper rounded font-serif text-[22px] text-ink placeholder:text-ink-4 focus-visible:outline-none focus-visible:border-steel focus-visible:ring-1 focus-visible:ring-steel tracking-[-0.01em]"
            />
          </div>
          <Button type="submit" className="h-[56px] px-[22px] text-[14px]">
            Search
          </Button>
        </form>
        {/* Scope tabs */}
        <div className="flex gap-1.5 flex-wrap">
          {([
            { key: 'models' as const,      label: 'Models' },
            { key: 'builds' as const,      label: 'Builds' },
            { key: 'makers' as const,      label: 'Makers' },
            { key: 'collections' as const, label: 'Collections' },
            { key: 'tags' as const,        label: 'Tags' },
          ]).map(({ key, label }) => {
            const isActive = scope === key
            const count = isActive ? total : null
            return (
              <button
                key={key}
                type="button"
                onClick={() => setScope(key)}
                className={`inline-flex items-center h-8 px-3.5 rounded border text-sm transition-colors ${
                  isActive
                    ? 'bg-ink text-paper border-ink'
                    : 'bg-paper text-ink-2 border-rule hover:border-ink hover:text-ink'
                }`}
              >
                {label}
                {count !== null && (
                  <span className="ml-1.5 font-mono text-[11px] opacity-70">· {count.toLocaleString()}</span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* Applied filter chips (models only) */}
      {scope === 'models' && hasActiveFilters && (
        <div className="flex flex-wrap gap-1.5 mb-4">
          {formats.map(f => (
            <AppliedChip key={f} label={`format: ${f}`} onRemove={() => toggleFormat(f)} />
          ))}
          {licenses.map(l => (
            <AppliedChip key={l} label={`license: ${l}`} onRemove={() => toggleLicense(l)} />
          ))}
          <button
            type="button"
            onClick={handleClearFilters}
            className="text-[11.5px] text-ink-3 bg-transparent border-0 px-1.5 py-1 cursor-pointer font-mono border-b border-rule-soft hover:text-ink"
          >
            clear all
          </button>
        </div>
      )}

      {/* Two-column layout */}
      <div className="grid grid-cols-[260px_1fr] gap-9">
        {/* LEFT SIDEBAR — only shown for models */}
        <aside className="sticky top-4 self-start max-h-[calc(100vh-40px)] overflow-auto">
          {scope === 'models' && (
            <>
              <FilterGroup label={copy.search.formatLabel} applied={formats.length || undefined}>
                {MODEL_FORMATS.map((f) => (
                  <FilterRow key={f} label={f} checked={formats.includes(f)} onClick={(e) => { e.preventDefault(); toggleFormat(f) }} />
                ))}
              </FilterGroup>

              <FilterGroup label={copy.search.licenseLabel} applied={licenses.length || undefined}>
                {SPDX_COMMON.map((l) => (
                  <FilterRow key={l} label={l} checked={licenses.includes(l)} onClick={(e) => { e.preventDefault(); toggleLicense(l) }} />
                ))}
              </FilterGroup>

              <FilterGroup label={copy.search.filterTypeLabel}>
                <FilterToggle label={copy.search.filterParametricOnly} on={isParametric} onClick={(e) => { e.preventDefault(); setIsParametric((v) => !v) }} />
                <FilterToggle label={copy.search.filterHasBuilds} on={isHasBuilds} onClick={(e) => { e.preventDefault(); setIsHasBuilds((v) => !v) }} />
                <FilterToggle label={copy.search.filterHasRemixes} on={isHasRemixes} onClick={(e) => { e.preventDefault(); setIsHasRemixes((v) => !v) }} />
              </FilterGroup>
            </>
          )}
        </aside>

        {/* RIGHT RESULTS */}
        <div>
          {/* Toolbar */}
          <div className="flex items-baseline justify-between pb-4 border-b border-rule mb-6">
            <div className="flex items-baseline gap-3.5">
              {showResults && !isLoading && total !== null ? (
                <span className="text-sub">
                  <span className="tabular-nums">{total.toLocaleString()}</span>
                  {' '}
                  <span className="text-ink-3 font-normal text-[16px]">for</span>
                  {' '}
                  <em className="italic text-steel">&ldquo;{q}&rdquo;</em>
                </span>
              ) : showResults ? (
                <span className="text-sub text-ink-2">{copy.common.loading}</span>
              ) : (
                <span className="text-sub text-ink-2">{copy.search.browseTitle}</span>
              )}
            </div>
            {scope === 'models' && (
              <div className="flex items-center gap-3">
                <ViewToggle value={viewMode} onChange={setViewMode} />
                <span className="w-px h-[22px] bg-rule" />
                <span className="font-mono text-[12px] text-ink-3 flex items-center gap-2">
                  {copy.search.sortLabel}
                  <select
                    value={sort}
                    onChange={handleSortChange}
                    className="bg-transparent text-ink border border-rule px-2 py-1 rounded font-mono text-[12px] focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-rule"
                  >
                    <option value="recent">{copy.search.sortRecent}</option>
                    <option value="most_built">{copy.search.sortMostBuilt}</option>
                    <option value="most_pinned">{copy.search.sortMostPinned}</option>
                  </select>
                </span>
              </div>
            )}
          </div>

          {/* Loading skeletons */}
          {(isLoading || (isFetching && items.length === 0)) && (
            <div className={scope === 'models' && viewMode === 'list' ? 'flex flex-col gap-4' : 'grid grid-cols-3 gap-4'}>
              {scope === 'tags' ? (
                Array.from({ length: 10 }).map((_, i) => (
                  <div key={i} className="h-10 bg-rule rounded animate-pulse" />
                ))
              ) : (
                Array.from({ length: 6 }).map((_, i) => (
                  <CardModelSummarySkeleton key={i} />
                ))
              )}
            </div>
          )}

          {/* Models */}
          {!isLoading && scope === 'models' && items.length > 0 && (
            <div className={viewMode === 'list' ? 'flex flex-col gap-4' : 'grid grid-cols-3 gap-4'}>
              {items.map((model, i) => (
                <CardModelSummary key={i} model={model as Record<string, unknown>} />
              ))}
            </div>
          )}

          {/* Makers */}
          {!isLoading && scope === 'makers' && items.length > 0 && (
            <div className="grid grid-cols-2 gap-3">
              {items.map((item, i) => (
                <MakerCard key={i} item={item as Record<string, unknown>} />
              ))}
            </div>
          )}

          {/* Builds */}
          {!isLoading && scope === 'builds' && items.length > 0 && (
            <div className="grid grid-cols-3 gap-4">
              {items.map((item, i) => (
                <BuildCard key={i} item={item as Record<string, unknown>} />
              ))}
            </div>
          )}

          {/* Collections */}
          {!isLoading && scope === 'collections' && items.length > 0 && (
            <div className="grid grid-cols-2 gap-3">
              {items.map((item, i) => (
                <CollectionCard key={i} item={item as Record<string, unknown>} />
              ))}
            </div>
          )}

          {/* Tags */}
          {!isLoading && scope === 'tags' && items.length > 0 && (
            <div className="flex flex-col gap-1.5">
              {items.map((item, i) => (
                <TagRow key={i} item={item as Record<string, unknown>} />
              ))}
            </div>
          )}

          {/* Empty state — has query, no results */}
          {showEmpty && (
            <div className="py-20 text-center space-y-4">
              <p className="text-sub text-ink-2 font-normal">{copy.search.emptyHeading}</p>
              <p className="text-[14px] text-ink-3">{copy.search.emptyBody(q)}</p>
              {scope === 'models' && hasActiveFilters && (
                <Button type="button" variant="outline" size="sm" onClick={handleClearFilters}>
                  {copy.common.clearFilters}
                </Button>
              )}
            </div>
          )}

          {/* Default empty state — no query */}
          {!showResults && !isLoading && (
            <div className="py-20 text-center">
              <p className="text-[15px] text-ink-3">{copy.search.noQueryPrompt}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
