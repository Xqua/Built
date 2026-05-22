// uses useState for tab + filter state, useQuery for builds feed
"use client"

import { useState, useMemo } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { NavGroup, NavLink } from '@/components/layouts/nav-link'
import { Eyebrow } from '@/components/ui/eyebrow'
import { Button } from '@/components/ui/button'
import { Avatar } from '@/components/ui/avatar'
import { CardActivityBuild } from '@/components/cards/activity/build-card'
import { useBuildsRecent } from '@/lib/queries/feeds'
import { copy } from '@/lib/copy'
import { INSTANCE, ROUTES } from '@/lib/constants'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface BuildItem {
  id: string
  builder_username: string
  builder_display_name?: string
  material?: string | null
  machine?: string | null
  notes?: string | null
  photo_url?: string | null
  photo_urls?: string[]
  created_at: string
  model_title?: string | null
  model_slug?: string | null
  model_username?: string | null
  model_version?: string | null
  pin_count?: number
  comment_count?: number
  is_editors_pick?: boolean
  is_remote?: boolean
}

type BuildsTab = 'network' | 'local' | 'following' | 'mine'
type TimeFilter = 'today' | 'week' | 'month' | 'all'
type SortOrder = 'recent' | 'pinned' | 'editors'
type MachineFilter = 'all' | '3dprinter' | 'cnc' | 'laser' | 'handtools' | 'other'

const MACHINE_LABELS: Record<MachineFilter, string> = {
  all: copy.builds.machineAll,
  '3dprinter': copy.builds.machine3D,
  cnc: copy.builds.machineCNC,
  laser: copy.builds.machineLaser,
  handtools: copy.builds.machineHandTools,
  other: copy.builds.machineOther,
}

const TIME_LABELS: Record<TimeFilter, string> = {
  today: copy.builds.filterToday,
  week: copy.builds.filterWeek,
  month: copy.builds.filterMonth,
  all: copy.builds.filterAll,
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
// Extract the last path segment from an AP URI to use as a URL-safe build ID.
// e.g. "http://a.built.local:8080/activities/93a71288" → "93a71288"
function buildShortId(id: string): string {
  try { return new URL(id).pathname.split('/').filter(Boolean).pop() ?? id } catch { return id }
}

function relativeTime(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime()
  const sec = Math.floor(ms / 1000)
  if (sec < 60) return 'just now'
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min} ${min === 1 ? 'min' : 'min'} ago`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr} ${hr === 1 ? 'hour' : 'hours'} ago`
  const day = Math.floor(hr / 24)
  return `${day} ${day === 1 ? 'day' : 'days'} ago`
}

function isWithin(iso: string, hours: number): boolean {
  return Date.now() - new Date(iso).getTime() < hours * 3_600_000
}

function matchesMachine(machine: string | null | undefined, filter: MachineFilter): boolean {
  if (filter === 'all') return true
  if (!machine) return filter === 'other'
  const m = machine.toLowerCase()
  if (filter === '3dprinter') return m.includes('prusa') || m.includes('bambu') || m.includes('voron') || m.includes('print')
  if (filter === 'cnc') return m.includes('cnc') || m.includes('mill') || m.includes('shapeoko') || m.includes('router')
  if (filter === 'laser') return m.includes('laser') || m.includes('lasersaur')
  if (filter === 'handtools') return m.includes('hand') || m.includes('chisel') || m.includes('saw')
  return true
}

function surfaceFor(machine: string | null | undefined): 'workbench' | 'cnc' | 'printer' | 'bench' | 'paper' {
  if (!machine) return 'workbench'
  const m = machine.toLowerCase()
  if (m.includes('cnc') || m.includes('mill') || m.includes('shapeoko')) return 'cnc'
  if (m.includes('prusa') || m.includes('bambu') || m.includes('voron') || m.includes('print')) return 'printer'
  if (m.includes('laser')) return 'bench'
  return 'workbench'
}

// ---------------------------------------------------------------------------
// Build link wrapper (no-op if model route info missing)
// ---------------------------------------------------------------------------
function BuildLink({ build, children }: { build: BuildItem; children: React.ReactNode }) {
  if (!build.model_username || !build.model_slug) return <>{children}</>
  return (
    <Link
      href={ROUTES.buildDetail(build.model_username, build.model_slug, build.id)}
      aria-label={`Build by @${build.builder_username}`}
      className="block"
    >
      {children}
    </Link>
  )
}

// ---------------------------------------------------------------------------
// Skeletons
// ---------------------------------------------------------------------------
function BuildGridSkeleton() {
  return (
    <div className="grid grid-cols-4 gap-3">
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <div key={i} className="rounded border border-rule bg-paper animate-pulse">
          <div className="aspect-square bg-paper-2 rounded-t" />
          <div className="p-3 space-y-1.5">
            <div className="h-2.5 w-3/4 bg-paper-2 rounded" />
            <div className="h-2.5 w-1/2 bg-paper-2 rounded" />
          </div>
        </div>
      ))}
    </div>
  )
}

function FeaturedSkeleton() {
  return (
    <div className="rounded border border-rule bg-paper animate-pulse mb-6">
      <div className="aspect-16/7 bg-paper-2 rounded-t" />
      <div className="p-5 space-y-3">
        <div className="h-3 w-1/4 bg-paper-2 rounded" />
        <div className="h-6 w-2/3 bg-paper-2 rounded" />
        <div className="h-3 w-full bg-paper-2 rounded" />
        <div className="h-3 w-3/4 bg-paper-2 rounded" />
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Error / empty states
// ---------------------------------------------------------------------------
function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="py-12 text-center space-y-4">
      <p className="font-mono text-sm text-ink-3">{copy.builds.errorMessage}</p>
      <Button variant="secondary" size="sm" onClick={onRetry}>
        {copy.builds.errorRetry}
      </Button>
    </div>
  )
}

function EmptyState() {
  return (
    <div className="py-16 text-center space-y-3">
      <p className="font-serif text-[20px] text-ink">{copy.builds.emptyTitle}</p>
      <p className="text-sm text-ink-3">{copy.builds.emptyMessage}</p>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Featured build card (full-width, top of today section)
// ---------------------------------------------------------------------------
interface FeaturedBuildCardProps {
  build: BuildItem
}

function FeaturedBuildCard({ build }: FeaturedBuildCardProps) {
  const initial = (build.builder_display_name ?? build.builder_username)?.[0]?.toUpperCase() ?? '?'
  const handle = `@${build.builder_username}`

  return (
    <article className="rounded border border-rule bg-paper overflow-hidden mb-5">
      {/* Photo */}
      <div className={`relative aspect-16/7 ${surfaceBg(surfaceFor(build.machine))}`}>
        {build.photo_url && (
          <Image
            src={build.photo_url}
            alt=""
            fill
            unoptimized
            className="object-cover"
            sizes="(min-width: 1024px) 60vw, 100vw"
          />
        )}
        <div className="absolute inset-x-2 top-2 flex justify-between items-start">
          {build.is_editors_pick && (
            <span className="font-mono text-[11px] text-paper bg-ink/60 px-2 py-0.5 rounded">
              {copy.builds.editorsPick} · {new Date(build.created_at).toLocaleDateString('en', { day: 'numeric', month: 'short' })}
            </span>
          )}
        </div>
        <div className="absolute inset-x-2 bottom-2 flex justify-between items-end font-mono text-[10.5px] tracking-wide text-paper [text-shadow:0_1px_4px_rgba(0,0,0,0.5)]">
          <span>{build.machine}</span>
          <span>{build.material}</span>
        </div>
      </div>

      {/* Body */}
      <div className="p-5">
        <div className="flex items-center gap-2.5 mb-3">
          <Avatar size="sm">{initial}</Avatar>
          <div className="min-w-0">
            <p className="font-medium text-sm truncate">
              {build.builder_display_name ?? build.builder_username}
            </p>
            <p className="font-mono text-xs text-ink-3">{handle} · {copy.builds.builtAgo(relativeTime(build.created_at))}</p>
          </div>
        </div>

        {build.notes && (
          <blockquote className="font-serif text-[18px] leading-snug text-ink mb-2">
            "{build.notes}"
          </blockquote>
        )}

        {build.model_title && (
          <div className="mt-3 pt-3 border-t border-rule-soft flex items-end justify-between gap-4">
            <div className="min-w-0">
              <p className="font-serif text-[15px] text-ink truncate">{build.model_title}</p>
              {build.model_username && (
                <p className="font-mono text-xs text-ink-3">
                  by @{build.model_username}
                  {build.model_version ? ` · ${build.model_version}` : ''}
                </p>
              )}
            </div>
            <div className="flex items-center gap-4 shrink-0">
              {typeof build.pin_count === 'number' && (
                <span className="font-mono text-xs text-ink-3">
                  <span className="font-medium text-ink">{build.pin_count}</span> pins
                </span>
              )}
              {typeof build.comment_count === 'number' && (
                <span className="font-mono text-xs text-ink-3">
                  <span className="font-medium text-ink">{build.comment_count}</span> replies
                </span>
              )}
              {build.model_username && build.model_slug ? (
                <Button variant="default" size="sm" aria-label={`Open build by ${build.builder_username}`}>
                  <Link href={ROUTES.buildDetail(build.model_username, build.model_slug, build.id)}>
                    {copy.builds.openBuild}
                  </Link>
                </Button>
              ) : (
                <Button variant="default" size="sm" aria-label={`Open build by ${build.builder_username}`} disabled>
                  {copy.builds.openBuild}
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </article>
  )
}

// Surface background helper (keeps the tailwind classes out of JSX string interpolation)
function surfaceBg(s: ReturnType<typeof surfaceFor>): string {
  const map: Record<ReturnType<typeof surfaceFor>, string> = {
    workbench: "bg-[radial-gradient(120%_80%_at_30%_20%,rgba(255,240,210,0.55),transparent_60%),linear-gradient(160deg,#C9B69A_0%,#8E7858_45%,#5B4A36_100%)]",
    cnc:       "bg-[radial-gradient(80%_80%_at_60%_40%,rgba(220,220,225,0.6),transparent_65%),linear-gradient(170deg,#6B6E72_0%,#3D4044_50%,#22252A_100%)]",
    printer:   "bg-[radial-gradient(60%_60%_at_50%_35%,rgba(255,240,225,0.45),transparent_65%),linear-gradient(180deg,#2A2620_0%,#15120E_100%)]",
    bench:     "bg-[radial-gradient(70%_70%_at_35%_25%,rgba(240,230,210,0.5),transparent_60%),linear-gradient(165deg,#B5A788_0%,#7A6A50_50%,#3F3625_100%)]",
    paper:     "bg-[radial-gradient(80%_80%_at_50%_30%,#F5F0E2_0%,#E5DDC8_65%,#C8BCA0_100%)]",
  }
  return map[s]
}

// ---------------------------------------------------------------------------
// Section header (Today / This week / Earlier)
// ---------------------------------------------------------------------------
function SectionHeader({ label, sub }: { label: string; sub: string }) {
  return (
    <div className="flex items-baseline justify-between py-3 border-b border-rule mb-4">
      <h3 className="font-serif text-[20px] text-ink">{label}</h3>
      <span className="font-mono text-xs text-ink-3">{sub}</span>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Maker card (right rail)
// ---------------------------------------------------------------------------
function MakerCard({ username, displayName, lastModel }: { username: string; displayName?: string; lastModel?: string }) {
  const initial = (displayName ?? username)[0]?.toUpperCase() ?? '?'
  return (
    <div className="px-4 py-3 flex items-center gap-2.5">
      <Avatar size="sm" className="size-8 text-xs shrink-0">{initial}</Avatar>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium truncate">{displayName ?? username}</p>
        <p className="font-mono text-[11px] text-ink-3 truncate">@{username}</p>
      </div>
      {lastModel && (
        <p className="font-mono text-[10.5px] text-ink-3 truncate max-w-20 shrink-0">{lastModel}</p>
      )}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Stats row
// ---------------------------------------------------------------------------
function StatsRow({ today, week, allTime }: { today: number; week: number; allTime: number }) {
  return (
    <div className="flex gap-8 mb-6">
      {[
        { value: today, label: copy.builds.statToday },
        { value: week, label: copy.builds.statWeek },
        { value: allTime, label: copy.builds.statAllTime },
      ].map(({ value, label }) => (
        <div key={label}>
          <div className="font-serif text-[28px] leading-none tabular-nums">{value.toLocaleString()}</div>
          <div className="font-mono text-[11px] text-ink-3 uppercase tracking-widest mt-0.5">{label}</div>
        </div>
      ))}
    </div>
  )
}

// ---------------------------------------------------------------------------
// Main client component
// ---------------------------------------------------------------------------
interface Props {
  actorUsername: string
  initialBuilds: unknown
}

export function BuildsClient({ actorUsername, initialBuilds }: Props) {
  const [tab, setTab] = useState<BuildsTab>('network')
  const [timeFilter, setTimeFilter] = useState<TimeFilter>('today')
  const [sortOrder] = useState<SortOrder>('recent')
  const [machineFilter, setMachineFilter] = useState<MachineFilter>('all')

  const {
    data: buildsData,
    isLoading,
    isError,
    refetch,
  } = useBuildsRecent({ pageSize: 48 }, { initialData: initialBuilds })

  // Normalise response
  const rawItems: BuildItem[] = useMemo(() => {
    const d = buildsData && typeof buildsData === 'object' && 'data' in (buildsData as object)
      ? (buildsData as { data: unknown }).data
      : buildsData
    if (!d || typeof d !== 'object') return []
    const o = d as Record<string, unknown>
    const items = o.items ?? o.builds ?? o.orderedItems
    if (!Array.isArray(items)) return []
    return items.map((item) => {
      const i = item as Record<string, unknown>
      return {
        id: buildShortId(String(i.id ?? Math.random())),
        // API field: actor_username (the builder)
        builder_username: String(i.actor_username ?? i.builder_username ?? i.builder_id ?? 'unknown'),
        builder_display_name: i.actor_display_name
          ? String(i.actor_display_name)
          : i.builder_display_name ? String(i.builder_display_name) : undefined,
        material: i.material ? String(i.material) : null,
        machine: i.machine ? String(i.machine) : null,
        notes: i.notes ? String(i.notes) : null,
        photo_url: typeof i.photo_url === 'string' && i.photo_url ? i.photo_url : null,
        photo_urls: Array.isArray(i.photo_urls)
          ? (i.photo_urls as string[]).filter(Boolean)
          : undefined,
        created_at: String(i.created_at ?? new Date().toISOString()),
        model_title: i.model_title ? String(i.model_title) : null,
        model_slug: i.model_slug ? String(i.model_slug) : null,
        // API field: model_owner_username (the model's author, not the builder)
        model_username: i.model_owner_username
          ? String(i.model_owner_username)
          : i.model_username ? String(i.model_username) : null,
        model_version: i.model_version ? String(i.model_version) : null,
        pin_count: typeof i.pin_count === 'number' ? i.pin_count : undefined,
        comment_count: typeof i.comment_count === 'number' ? i.comment_count : undefined,
        is_editors_pick: Boolean(i.is_editors_pick),
        is_remote: Boolean(i.is_remote),
      } satisfies BuildItem
    })
  }, [buildsData])

  // Tab filter (Local/Following/Mine are no-op without AP context — show empty state)
  const tabFiltered = useMemo(() => {
    if (tab === 'mine') return rawItems.filter(b => b.builder_username === actorUsername)
    if (tab === 'local') return rawItems.filter(b => !b.is_remote)
    return rawItems
  }, [rawItems, tab, actorUsername])

  // Machine filter
  const machineFiltered = useMemo(
    () => tabFiltered.filter(b => matchesMachine(b.machine, machineFilter)),
    [tabFiltered, machineFilter],
  )

  // Time filter
  const timeFiltered = useMemo(() => {
    if (timeFilter === 'today') return machineFiltered.filter(b => isWithin(b.created_at, 24))
    if (timeFilter === 'week') return machineFiltered.filter(b => isWithin(b.created_at, 24 * 7))
    if (timeFilter === 'month') return machineFiltered.filter(b => isWithin(b.created_at, 24 * 30))
    return machineFiltered
  }, [machineFiltered, timeFilter])

  // Sort
  const sorted = useMemo(() => {
    if (sortOrder === 'pinned') return [...timeFiltered].sort((a, b) => (b.pin_count ?? 0) - (a.pin_count ?? 0))
    if (sortOrder === 'editors') return [...timeFiltered].sort((a, b) => Number(b.is_editors_pick) - Number(a.is_editors_pick))
    return timeFiltered
  }, [timeFiltered, sortOrder])

  // Section grouping: featured (top editor pick or first), today, week, older
  const featured = sorted.find(b => b.is_editors_pick) ?? sorted[0]
  const rest = sorted.filter(b => b !== featured)
  const todayItems = rest.filter(b => isWithin(b.created_at, 24))
  const weekItems = rest.filter(b => !isWithin(b.created_at, 24) && isWithin(b.created_at, 24 * 7))
  const olderItems = rest.filter(b => !isWithin(b.created_at, 24 * 7))

  // Stats
  const todayCount = rawItems.filter(b => isWithin(b.created_at, 24)).length
  const weekCount = rawItems.filter(b => isWithin(b.created_at, 24 * 7)).length
  const total = (() => {
    const d = buildsData && typeof buildsData === 'object' && 'data' in (buildsData as object)
      ? (buildsData as { data: unknown }).data
      : buildsData
    if (d && typeof d === 'object') {
      const o = d as Record<string, unknown>
      if (typeof o.total === 'number') return o.total
    }
    return rawItems.length
  })()

  // Unique makers from today's builds (for right rail)
  const makersToday = useMemo(() => {
    const seen = new Set<string>()
    const makers: BuildItem[] = []
    for (const b of rawItems) {
      if (!isWithin(b.created_at, 24)) continue
      if (!seen.has(b.builder_username)) {
        seen.add(b.builder_username)
        makers.push(b)
      }
    }
    return makers
  }, [rawItems])

  return (
    <div className="container-page py-7 grid grid-cols-[220px_1fr_280px] gap-8">

      {/* LEFT RAIL */}
      <aside className="space-y-6">
        <NavGroup label="Feed">
          <NavLink
            active={tab === 'network'}
            label={copy.builds.tabNetwork}
            sub={copy.builds.tabNetworkSub}
            href="#"
            onClick={() => setTab('network')}
          />
          <NavLink
            active={tab === 'local'}
            label={copy.builds.tabLocal}
            sub={INSTANCE.domain}
            href="#"
            onClick={() => setTab('local')}
          />
          <NavLink
            active={tab === 'following'}
            label={copy.builds.tabFollowing}
            href="#"
            onClick={() => setTab('following')}
          />
          {actorUsername && (
            <NavLink
              active={tab === 'mine'}
              label={copy.builds.tabMine}
              href="#"
              onClick={() => setTab('mine')}
            />
          )}
        </NavGroup>

        <NavGroup label="Machine">
          {(Object.entries(MACHINE_LABELS) as [MachineFilter, string][]).map(([key, label]) => (
            <NavLink
              key={key}
              active={machineFilter === key}
              label={label}
              href="#"
              onClick={() => setMachineFilter(key)}
            />
          ))}
        </NavGroup>
      </aside>

      {/* CENTER */}
      <main className="min-w-0">
        {/* Page header */}
        <header className="mb-6">
          <Eyebrow className="block mb-1">{copy.builds.eyebrow}</Eyebrow>
          <h1 className="text-hero mb-2">{copy.builds.title}</h1>
          <p className="text-sm text-ink-3 max-w-130 leading-relaxed">{copy.builds.subtitle}</p>
          {!isLoading && !isError && rawItems.length > 0 && (
            <div className="mt-5">
              <StatsRow today={todayCount} week={weekCount} allTime={total} />
            </div>
          )}
        </header>

        {/* Filters bar */}
        <div className="flex items-center justify-between pb-4 border-b border-rule mb-6">
          <div className="flex items-center gap-1">
            {(Object.entries(TIME_LABELS) as [TimeFilter, string][]).map(([key, label]) => (
              <button
                key={key}
                onClick={() => setTimeFilter(key)}
                aria-pressed={timeFilter === key}
                className={`font-mono text-xs px-2.5 py-1 rounded transition-colors ${
                  timeFilter === key
                    ? 'bg-ink text-paper'
                    : 'text-ink-3 hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <span className="font-mono text-xs text-ink-3">
            {sorted.length > 0 ? `${sorted.length} builds` : ''}
          </span>
        </div>

        {/* Loading state */}
        {isLoading && !buildsData && (
          <>
            <FeaturedSkeleton />
            <BuildGridSkeleton />
          </>
        )}

        {/* Error state */}
        {isError && <ErrorState onRetry={refetch} />}

        {/* Empty state */}
        {!isLoading && !isError && sorted.length === 0 && <EmptyState />}

        {/* Feed */}
        {!isLoading && !isError && sorted.length > 0 && (
          <>
            {/* Featured build */}
            {featured && <FeaturedBuildCard build={featured} />}

            {/* Today */}
            {todayItems.length > 0 && (
              <section aria-label={copy.builds.sectionToday}>
                <SectionHeader
                  label={copy.builds.sectionToday}
                  sub={`${new Date().toLocaleDateString('en', { day: 'numeric', month: 'long', year: 'numeric' })} · ${todayCount} builds`}
                />
                <div className="grid grid-cols-4 gap-3 mb-8">
                  {todayItems.map(b => (
                    <BuildLink key={b.id} build={b}>
                      <CardActivityBuild
                        surface={surfaceFor(b.machine)}
                        photoUrl={b.photo_urls?.[0] ?? b.photo_url}
                        handle={`@${b.builder_username}`}
                        machine={b.machine ?? undefined}
                        material={b.material ?? undefined}
                        when={relativeTime(b.created_at)}
                        note={b.notes ?? undefined}
                        remote={b.is_remote}
                      />
                    </BuildLink>
                  ))}
                </div>
              </section>
            )}

            {/* This week */}
            {weekItems.length > 0 && (
              <section aria-label={copy.builds.sectionWeek}>
                <SectionHeader
                  label={copy.builds.sectionWeek}
                  sub={`builds from the last 7 days · ${weekCount} total`}
                />
                <div className="grid grid-cols-5 gap-2.5 mb-8">
                  {weekItems.map(b => (
                    <BuildLink key={b.id} build={b}>
                      <CardActivityBuild
                        surface={surfaceFor(b.machine)}
                        photoUrl={b.photo_urls?.[0] ?? b.photo_url}
                        handle={`@${b.builder_username}`}
                        machine={b.machine ?? undefined}
                        material={b.material ?? undefined}
                        when={relativeTime(b.created_at)}
                        note={b.notes ?? undefined}
                        remote={b.is_remote}
                      />
                    </BuildLink>
                  ))}
                </div>
              </section>
            )}

            {/* Older */}
            {olderItems.length > 0 && (
              <section aria-label={copy.builds.sectionOlder}>
                <SectionHeader
                  label={copy.builds.sectionOlder}
                  sub={`${olderItems.length} builds`}
                />
                <div className="grid grid-cols-5 gap-2.5">
                  {olderItems.map(b => (
                    <BuildLink key={b.id} build={b}>
                      <CardActivityBuild
                        surface={surfaceFor(b.machine)}
                        photoUrl={b.photo_urls?.[0] ?? b.photo_url}
                        handle={`@${b.builder_username}`}
                        machine={b.machine ?? undefined}
                        material={b.material ?? undefined}
                        when={relativeTime(b.created_at)}
                        note={b.notes ?? undefined}
                        remote={b.is_remote}
                      />
                    </BuildLink>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>

      {/* RIGHT RAIL */}
      <aside className="space-y-4">
        <div className="border border-rule rounded bg-paper">
          <header className="px-4 py-3 border-b border-rule-soft">
            <Eyebrow>{copy.builds.makersTitle}</Eyebrow>
          </header>
          {makersToday.length > 0 ? (
            <ul className="divide-y divide-rule-soft">
              {makersToday.slice(0, 8).map((b) => (
                <li key={b.builder_username}>
                  <MakerCard
                    username={b.builder_username}
                    displayName={b.builder_display_name}
                    lastModel={b.model_title ?? undefined}
                  />
                </li>
              ))}
            </ul>
          ) : isLoading ? (
            <div className="p-4 space-y-2">
              {[0, 1, 2, 3].map(i => (
                <div key={i} className="flex items-center gap-2 animate-pulse">
                  <div className="size-8 rounded-full bg-paper-2 shrink-0" />
                  <div className="flex-1 space-y-1">
                    <div className="h-2.5 w-3/4 bg-paper-2 rounded" />
                    <div className="h-2.5 w-1/2 bg-paper-2 rounded" />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="px-4 py-6 text-center font-mono text-xs text-ink-3">
              {copy.builds.emptyMessage}
            </div>
          )}
          {makersToday.length > 0 && (
            <footer className="px-4 py-2.5 border-t border-rule-soft">
              <p className="font-mono text-[11px] text-ink-3">
                {copy.builds.makersSub(makersToday.length)}
              </p>
            </footer>
          )}
        </div>
      </aside>

    </div>
  )
}
