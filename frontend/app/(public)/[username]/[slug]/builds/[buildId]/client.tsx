// uses useQuery for builds + model data; memoises build lookup
"use client"

import React, { useMemo } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Avatar } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Eyebrow } from '@/components/ui/eyebrow'
import { CardActivityBuild } from '@/components/cards/activity/build-card'
import { useModelBuilds, useModel } from '@/lib/queries/models'
import { CommentThread } from '@/components/cards/activity/comment-thread'
import { ButtonActorFollow } from '@/components/buttons/actors/follow'
import { baseUrl } from '@/lib/sdk'
import { copy } from '@/lib/copy'
import { ROUTES } from '@/lib/constants'
import { cn } from '@/lib/utils'

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
interface BuildRecord {
  id: string
  builder_username: string
  builder_display_name?: string
  builder_bio?: string
  builder_avatar_url?: string | null
  builder_followers?: number
  builder_model_count?: number
  builder_build_count?: number
  material?: string | null
  machine?: string | null
  notes?: string | null
  photo_url?: string | null
  photos?: string[]
  created_at: string
  pin_count?: number
  comment_count?: number
  is_editors_pick?: boolean
  machine_make?: string | null
  machine_model_str?: string | null
  machine_nozzle?: string | null
  machine_bed?: string | null
  slicer?: string | null
  layer_height?: string | null
  infill?: string | null
  print_temp?: string | null
  print_time?: string | null
  filament_used?: string | null
  hardware?: string | null
  load_tested?: string | null
  first_attempt?: boolean | null
  self_rating?: string | null
  cost?: string | null
}

interface ModelRecord {
  name?: string
  description?: string
  license?: string
  version?: string
  build_count?: number
  remix_count?: number
  pin_count?: number
  thumbnail_url?: string
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function buildShortId(id: string): string {
  try { return new URL(id).pathname.split('/').filter(Boolean).pop() ?? id } catch { return id }
}

function relativeTime(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime()
  const sec = Math.floor(ms / 1000)
  if (sec < 60) return 'just now'
  const min = Math.floor(sec / 60)
  if (min < 60) return `${min}m ago`
  const hr = Math.floor(min / 60)
  if (hr < 24) return `${hr}h ago`
  const day = Math.floor(hr / 24)
  return `${day}d ago`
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
// Surface gradient backgrounds
// ---------------------------------------------------------------------------
const SURFACE_BG: Record<string, string> = {
  workbench: "bg-[radial-gradient(120%_80%_at_30%_20%,rgba(255,240,210,0.55),transparent_60%),linear-gradient(160deg,#C9B69A_0%,#8E7858_45%,#5B4A36_100%)]",
  cnc:       "bg-[radial-gradient(80%_80%_at_60%_40%,rgba(220,220,225,0.6),transparent_65%),linear-gradient(170deg,#6B6E72_0%,#3D4044_50%,#22252A_100%)]",
  printer:   "bg-[radial-gradient(60%_60%_at_50%_35%,rgba(255,240,225,0.45),transparent_65%),linear-gradient(180deg,#2A2620_0%,#15120E_100%)]",
  bench:     "bg-[radial-gradient(70%_70%_at_35%_25%,rgba(240,230,210,0.5),transparent_60%),linear-gradient(165deg,#B5A788_0%,#7A6A50_50%,#3F3625_100%)]",
  paper:     "bg-[radial-gradient(80%_80%_at_50%_30%,#F5F0E2_0%,#E5DDC8_65%,#C8BCA0_100%)]",
}

// ---------------------------------------------------------------------------
// Photo grid — 1 photo: full-width hero. 2–3: large left + stacked right.
// 4+: large left + 2 right + 1 bottom-left.
// ---------------------------------------------------------------------------
function PhotoGrid({ photos, surface }: { photos: string[]; surface: string }) {
  const bg = SURFACE_BG[surface] ?? SURFACE_BG.workbench

  function Tile({ src, caption, className }: { src: string | null; caption?: string; className?: string }) {
    return (
      <div className={cn('relative overflow-hidden rounded border border-rule', bg, className)}>
        {src && (
          <Image
            src={src}
            alt=""
            fill
            unoptimized
            className="object-cover"
            sizes="(min-width: 1024px) 50vw, 100vw"
          />
        )}
        {caption && (
          <span className="absolute bottom-2 left-2 font-mono text-[10.5px] text-paper [text-shadow:0_1px_4px_rgba(0,0,0,0.6)] z-10">
            {caption}
          </span>
        )}
      </div>
    )
  }

  if (photos.length === 0) {
    return <Tile src={null} className="aspect-video mb-6" />
  }

  if (photos.length === 1) {
    return <Tile src={photos[0]} caption="hero" className="aspect-video mb-6" />
  }

  // 2-3 photos: large hero left + stacked right
  if (photos.length <= 3) {
    return (
      <div className="grid grid-cols-[2fr_1fr] gap-2 mb-6" style={{ aspectRatio: '16/7' }}>
        <Tile src={photos[0]} caption="hero" className="h-full" />
        <div className="flex flex-col gap-2">
          {photos.slice(1, 3).map((p, i) => (
            <Tile key={i} src={p} className="flex-1" />
          ))}
        </div>
      </div>
    )
  }

  // 4 photos: hero top-left + 2 stacked right + 1 bottom-left
  return (
    <div className="mb-6 space-y-2">
      <div className="grid grid-cols-[2fr_1fr] gap-2" style={{ aspectRatio: '16/7' }}>
        <Tile src={photos[0]} caption="hero" className="h-full" />
        <div className="flex flex-col gap-2">
          <Tile src={photos[1]} className="flex-1" />
          <Tile src={photos[2]} className="flex-1" />
        </div>
      </div>
      <div className="grid grid-cols-4 gap-2">
        <Tile src={photos[3]} className="aspect-square" />
        {photos.slice(4, 7).map((p, i) => (
          <Tile key={i} src={p} className="aspect-square" />
        ))}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Spec row — right-aligned value
// ---------------------------------------------------------------------------
function SpecRow({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null
  return (
    <div className="flex items-baseline gap-3 py-1.5 border-b border-rule-soft last:border-0">
      <span className="font-mono text-[11px] text-ink-3 uppercase tracking-widest w-28 shrink-0">{label}</span>
      <span className="font-mono text-[12px] text-ink">{value}</span>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Two-column spec section (Machine | Material)
// ---------------------------------------------------------------------------
function SpecColumn({ title, rows }: { title: string; rows: { label: string; value: string | null | undefined }[] }) {
  const visible = rows.filter(r => r.value)
  if (visible.length === 0) return null
  return (
    <div>
      <Eyebrow className="block mb-2">{title}</Eyebrow>
      <div>
        {visible.map(({ label, value }) => (
          <div key={label} className="flex items-baseline gap-2 py-1.5 border-b border-rule-soft last:border-0">
            <span className="font-mono text-[10.5px] text-ink-3 uppercase tracking-widest w-20 shrink-0">{label}</span>
            <span className="font-mono text-[12px] text-ink">{value}</span>
          </div>
        ))}
      </div>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Skeleton / error / not-found
// ---------------------------------------------------------------------------
function BuildDetailSkeleton() {
  return (
    <div className="container-page py-8 grid grid-cols-[1fr_300px] gap-8 animate-pulse">
      <div className="space-y-5">
        <div className="h-3 w-48 bg-paper-2 rounded" />
        <div className="h-4 w-40 bg-paper-2 rounded" />
        <div className="h-10 w-3/4 bg-paper-2 rounded" />
        <div className="aspect-video bg-paper-2 rounded" />
        <div className="space-y-2">
          <div className="h-3 w-full bg-paper-2 rounded" />
          <div className="h-3 w-5/6 bg-paper-2 rounded" />
          <div className="h-3 w-4/5 bg-paper-2 rounded" />
        </div>
      </div>
      <div className="space-y-4">
        <div className="h-28 bg-paper-2 rounded" />
        <div className="h-44 bg-paper-2 rounded" />
        <div className="h-36 bg-paper-2 rounded" />
        <div className="h-44 bg-paper-2 rounded" />
      </div>
    </div>
  )
}

function ErrorState({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="container-page py-20 text-center space-y-4">
      <p className="font-mono text-sm text-ink-3">{copy.buildDetail.errorMessage}</p>
      <Button variant="secondary" size="sm" onClick={onRetry}>{copy.buildDetail.errorRetry}</Button>
    </div>
  )
}

function NotFound() {
  return (
    <div className="container-page py-20 text-center">
      <p className="font-serif text-[20px] text-ink">{copy.buildDetail.notFound}</p>
    </div>
  )
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------
interface Props {
  modelUsername: string
  modelSlug: string
  buildId: string
  initialBuilds: unknown
  initialModel: unknown
  initialModelActor: unknown
  token?: string
  viewerUsername?: string
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------
export function BuildDetailClient({
  modelUsername,
  modelSlug,
  buildId,
  initialBuilds,
  initialModel,
  token,
  viewerUsername,
}: Props) {
  const {
    data: buildsData,
    isLoading: buildsLoading,
    isError: buildsError,
    refetch: refetchBuilds,
  } = useModelBuilds(modelUsername, modelSlug, { initialData: initialBuilds })

  const {
    data: modelData,
    isLoading: modelLoading,
  } = useModel(modelUsername, modelSlug, { initialData: initialModel })

  const isLoading = buildsLoading || modelLoading

  // Normalise builds list and find our build
  const { build, otherBuilds } = useMemo(() => {
    const d =
      buildsData && typeof buildsData === 'object' && 'data' in (buildsData as object)
        ? (buildsData as { data: unknown }).data
        : buildsData
    if (!d || typeof d !== 'object') return { build: null, otherBuilds: [] }
    const o = d as Record<string, unknown>
    const items = o.items ?? o.builds ?? o.orderedItems
    if (!Array.isArray(items)) return { build: null, otherBuilds: [] }

    const mapped: BuildRecord[] = items.map((item) => {
      const i = item as Record<string, unknown>
      return {
        id: buildShortId(String(i.id ?? '')),
        builder_username: String(i.actor_username ?? i.builder_username ?? i.builder_id ?? 'unknown'),
        builder_display_name: i.actor_display_name ? String(i.actor_display_name)
          : i.builder_display_name ? String(i.builder_display_name) : undefined,
        builder_bio: i.builder_bio ? String(i.builder_bio) : undefined,
        builder_avatar_url: i.actor_avatar_url ? String(i.actor_avatar_url)
          : i.builder_avatar_url ? String(i.builder_avatar_url) : null,
        builder_followers: typeof i.builder_followers === 'number' ? i.builder_followers : undefined,
        builder_model_count: typeof i.builder_model_count === 'number' ? i.builder_model_count : undefined,
        builder_build_count: typeof i.builder_build_count === 'number' ? i.builder_build_count : undefined,
        material: i.material ? String(i.material) : null,
        machine: i.machine ? String(i.machine) : null,
        notes: i.notes ? String(i.notes) : null,
        photo_url: i.photo_url ? String(i.photo_url) : null,
        // photo_urls from new multi-photo backend; fall back to legacy photos / photo_url
        photos: Array.isArray(i.photo_urls) ? (i.photo_urls as string[])
          : Array.isArray(i.photos) ? (i.photos as string[])
          : undefined,
        created_at: String(i.created_at ?? new Date().toISOString()),
        pin_count: typeof i.pin_count === 'number' ? i.pin_count : undefined,
        comment_count: typeof i.comment_count === 'number' ? i.comment_count : undefined,
        machine_make: i.machine_make ? String(i.machine_make) : null,
        machine_model_str: i.machine_model ? String(i.machine_model) : null,
        machine_nozzle: i.machine_nozzle ? String(i.machine_nozzle) : null,
        machine_bed: i.machine_bed ? String(i.machine_bed) : null,
        slicer: i.slicer ? String(i.slicer) : null,
        layer_height: i.layer_height ? String(i.layer_height) : null,
        infill: i.infill ? String(i.infill) : null,
        print_temp: i.print_temp ? String(i.print_temp) : null,
        print_time: i.print_time ? String(i.print_time) : null,
        filament_used: i.filament_used ? String(i.filament_used) : null,
        hardware: i.hardware ? String(i.hardware) : null,
        load_tested: i.load_tested ? String(i.load_tested) : null,
        first_attempt: typeof i.first_attempt === 'boolean' ? i.first_attempt : null,
        self_rating: i.self_rating ? String(i.self_rating) : null,
        cost: i.cost ? String(i.cost) : null,
      } as BuildRecord
    })

    const found = mapped.find(b => b.id === buildId) ?? null
    const others = mapped.filter(b => b.id !== buildId).slice(0, 6)
    return { build: found, otherBuilds: others }
  }, [buildsData, buildId])

  // Normalise model
  const model: ModelRecord | null = useMemo(() => {
    const d =
      modelData && typeof modelData === 'object' && 'data' in (modelData as object)
        ? (modelData as { data: unknown }).data
        : modelData
    if (!d || typeof d !== 'object') return null
    const o = d as Record<string, unknown>
    return {
      name: o.name ? String(o.name) : undefined,
      description: o.description ? String(o.description) : undefined,
      license: o.license ? String(o.license) : undefined,
      version: o.version ? String(o.version) : undefined,
      build_count: typeof o.build_count === 'number' ? o.build_count : undefined,
      remix_count: typeof o.remix_count === 'number' ? o.remix_count : undefined,
      pin_count: typeof o.pin_count === 'number' ? o.pin_count : undefined,
      thumbnail_url: o.thumbnail_url ? String(o.thumbnail_url) : undefined,
    }
  }, [modelData])

  if (isLoading && !buildsData) return <BuildDetailSkeleton />
  if (buildsError) return <ErrorState onRetry={refetchBuilds} />
  if (!isLoading && !buildsError && !build) return <NotFound />
  if (!build) return <BuildDetailSkeleton />

  const surface = surfaceFor(build.machine)
  const builderHandle = `@${build.builder_username}`
  const builderInitial = (build.builder_display_name ?? build.builder_username)[0]?.toUpperCase() ?? '?'
  const modelName = model?.name ?? modelSlug
  const isOwnBuild = build.builder_username === viewerUsername

  const photoList: string[] = build.photos?.length
    ? build.photos
    : build.photo_url ? [build.photo_url] : []

  // AT A GLANCE rows
  const glanceRows = [
    { label: 'Machine',     value: build.machine },
    { label: 'Material',    value: build.material },
    { label: 'Print time',  value: build.print_time },
    { label: 'Filament',    value: build.filament_used },
    { label: 'Hardware',    value: build.hardware },
    { label: 'Load tested', value: build.load_tested },
    { label: 'Rating',      value: build.self_rating },
  ].filter(r => r.value)

  return (
    <div className="container-page py-8 grid grid-cols-[1fr_300px] gap-10">

      {/* ------------------------------------------------------------------ */}
      {/* LEFT — main content                                                 */}
      {/* ------------------------------------------------------------------ */}
      <article>
        {/* Breadcrumb */}
        <nav aria-label="Breadcrumb" className="font-mono text-[11px] text-ink-3 mb-6 flex items-center gap-1.5">
          <Link href={ROUTES.actorProfile(build.builder_username)} className="hover:text-ink transition-colors">
            {builderHandle}
          </Link>
          <span>/</span>
          <Link href={ROUTES.builds} className="hover:text-ink transition-colors">
            {copy.buildDetail.breadcrumbBuilds}
          </Link>
          <span>/</span>
          <Link href={ROUTES.modelDetail(modelUsername, modelSlug)} className="hover:text-ink transition-colors">
            {modelSlug}
          </Link>
          <span>·</span>
          <span className="text-ink">b/{buildId.slice(0, 3)}</span>
        </nav>

        {/* Actor header */}
        <div className="flex items-start justify-between mb-5">
          <div className="flex items-center gap-3">
            {build.builder_avatar_url ? (
              <div className="relative size-10 rounded-full overflow-hidden shrink-0">
                <Image
                  src={build.builder_avatar_url}
                  alt={builderHandle}
                  fill unoptimized className="object-cover" sizes="40px"
                />
              </div>
            ) : (
              <Avatar size="md">{builderInitial}</Avatar>
            )}
            <div>
              <p className="font-serif text-[17px] leading-tight">
                {build.builder_display_name ?? build.builder_username}
                <span className="font-mono text-[11px] text-ink-3 ml-2">{builderHandle}</span>
              </p>
              <p className="font-mono text-[11px] text-ink-3 mt-0.5">
                {copy.buildDetail.builtAgo(relativeTime(build.created_at))}
                {' · '}
                {new Date(build.created_at).toLocaleDateString('en', { year: 'numeric', month: 'short', day: 'numeric' })}
              </p>
            </div>
          </div>
          {!isOwnBuild && (
            <ButtonActorFollow
              targetUsername={build.builder_username}
              targetActorUrl={`${baseUrl}/users/${build.builder_username}`}
              token={token}
              viewerUsername={viewerUsername}
            />
          )}
        </div>

        {/* Eyebrow + Quote headline */}
        <Eyebrow className="block mb-3">{copy.buildDetail.eyebrow}</Eyebrow>
        {build.notes && (
          <h1 className="font-serif text-[38px] leading-[1.1] text-ink mb-7 max-w-160">
            &ldquo;{build.notes.length > 160 ? build.notes.slice(0, 160) + '…' : build.notes}&rdquo;
          </h1>
        )}

        {/* Built from card */}
        <Link
          href={ROUTES.modelDetail(modelUsername, modelSlug)}
          className="flex items-center gap-4 px-4 py-3 rounded border border-rule bg-paper hover:border-steel transition-colors mb-7 no-underline group"
          aria-label={`View source model: ${modelName}`}
        >
          {/* Tiny model thumbnail */}
          <div className={cn('relative size-12 rounded shrink-0 overflow-hidden', SURFACE_BG[surface])}>
            {model?.thumbnail_url && (
              <Image
                src={model.thumbnail_url}
                alt="" fill unoptimized className="object-cover" sizes="48px"
              />
            )}
          </div>
          <div className="flex-1 min-w-0">
            <Eyebrow className="block mb-0.5">Built from</Eyebrow>
            <p className="font-serif text-[16px] text-ink group-hover:underline truncate">{modelName}</p>
            <p className="font-mono text-[11px] text-ink-3">
              by @{modelUsername}
              {model?.version ? ` · ${model.version}` : ''}
              {model?.license ? ` · ${model.license}` : ''}
            </p>
          </div>
          <span className="font-mono text-xs text-ink-3 shrink-0">→</span>
        </Link>

        {/* Photo grid */}
        <PhotoGrid photos={photoList} surface={surface} />

        {/* Build notes */}
        {build.notes && (
          <section aria-label={copy.buildDetail.buildNotes} className="mb-9">
            <h2 className="font-serif text-[20px] text-ink mb-4">{copy.buildDetail.buildNotes}</h2>
            <div className="font-sans text-[15px] text-ink leading-relaxed space-y-3">
              {build.notes.split('\n\n').map((para, i) => (
                <p key={i}>{para}</p>
              ))}
            </div>
          </section>
        )}

        {/* How it was made — two-column */}
        {(build.machine || build.material || build.slicer || build.print_time) && (
          <section aria-label={copy.buildDetail.howItWasMade} className="mb-9">
            <h2 className="font-serif text-[20px] text-ink mb-5">{copy.buildDetail.howItWasMade}</h2>

            <div className="grid grid-cols-2 gap-8 mb-6">
              <SpecColumn
                title={copy.buildDetail.machine}
                rows={[
                  { label: 'Make',    value: build.machine_make },
                  { label: 'Model',   value: build.machine_model_str ?? build.machine },
                  { label: 'Nozzle',  value: build.machine_nozzle },
                  { label: 'Bed',     value: build.machine_bed },
                ]}
              />
              <SpecColumn
                title={copy.buildDetail.material}
                rows={[
                  { label: 'Filament', value: build.material },
                  { label: 'Cost',     value: build.cost },
                ]}
              />
            </div>

            {(build.slicer || build.layer_height || build.print_time) && (
              <div className="grid grid-cols-2 gap-8">
                <SpecColumn
                  title={copy.buildDetail.slicerProfile}
                  rows={[
                    { label: 'Slicer',  value: build.slicer },
                    { label: 'Layer',   value: build.layer_height },
                    { label: 'Infill',  value: build.infill },
                    { label: 'Temp',    value: build.print_temp },
                  ]}
                />
                <SpecColumn
                  title={copy.buildDetail.outcome}
                  rows={[
                    { label: 'Time',       value: build.print_time },
                    { label: 'Filament',   value: build.filament_used },
                    { label: '1st try',    value: build.first_attempt != null ? (build.first_attempt ? 'yes' : 'needed iteration') : null },
                    { label: 'Rating',     value: build.self_rating },
                  ]}
                />
              </div>
            )}
          </section>
        )}

        {/* Comments */}
        <div className="mb-8">
          <CommentThread
            modelUsername={modelUsername}
            modelSlug={modelSlug}
            token={token}
            heading={copy.buildDetail.comments}
          />
        </div>
      </article>

      {/* ------------------------------------------------------------------ */}
      {/* RIGHT RAIL                                                          */}
      {/* ------------------------------------------------------------------ */}
      <aside className="space-y-3.5">

        {/* Pin + I built this too */}
        <div className="rounded border border-rule bg-paper p-4 space-y-3">
          {/* Pin row */}
          <div className="flex items-center justify-between">
            <p className="font-mono text-[12px] text-ink-3">
              {typeof build.pin_count === 'number' && (
                <><span className="font-medium text-ink">{build.pin_count}</span> {' pinned this build'}</>
              )}
            </p>
            <Button variant="secondary" size="sm" className="shrink-0">
              {copy.buildDetail.pinButton}
            </Button>
          </div>

          {/* I built this too */}
          {!isOwnBuild && (
            <Button variant="default" size="sm" className="w-full justify-center gap-1.5">
              <span>↑</span>
              {copy.buildDetail.iBuiltThisToo}
            </Button>
          )}

          <Link
            href={ROUTES.remix(modelUsername, modelSlug)}
            className="block font-mono text-[11px] text-ink-3 hover:text-ink transition-colors"
          >
            {copy.buildDetail.remixSource}
          </Link>
        </div>

        {/* At a glance */}
        {glanceRows.length > 0 && (
          <div className="rounded border border-rule bg-paper p-4">
            <Eyebrow className="block mb-3">{copy.buildDetail.atAGlance}</Eyebrow>
            <dl>
              {glanceRows.map(({ label, value }) => (
                <div key={label} className="flex items-baseline gap-2 py-1.5 border-b border-rule-soft last:border-0">
                  <dt className="font-mono text-[10.5px] text-ink-3 uppercase tracking-widest w-24 shrink-0">{label}</dt>
                  <dd className="font-mono text-[12px] text-ink truncate">{value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}

        {/* Source model card */}
        <div className="rounded border border-rule bg-paper overflow-hidden">
          <div className={cn('relative aspect-video', SURFACE_BG[surface])}>
            {model?.thumbnail_url && (
              <Image
                src={model.thumbnail_url}
                alt={modelName}
                fill unoptimized className="object-cover" sizes="300px"
              />
            )}
          </div>
          <div className="p-4">
            <Eyebrow className="block mb-2">{copy.buildDetail.sourceModel}</Eyebrow>
            <p className="font-serif text-[15px] text-ink mb-0.5">{modelName}</p>
            <p className="font-mono text-[11px] text-ink-3 mb-3">
              @{modelUsername}
              {model?.version ? ` · ${model.version}` : ''}
            </p>
            {model && (
              <div className="flex gap-3 font-mono text-[11px] text-ink-3 mb-3">
                {model.build_count != null && <span><span className="text-ink font-medium">{model.build_count}</span> built</span>}
                {model.remix_count != null && <span><span className="text-ink font-medium">{model.remix_count}</span> remix</span>}
                {model.pin_count != null && <span><span className="text-ink font-medium">{model.pin_count}</span> pin</span>}
              </div>
            )}
            <Button variant="secondary" size="sm" className="w-full" nativeButton={false} render={
              <Link href={ROUTES.modelDetail(modelUsername, modelSlug)} />
            }>
              {copy.buildDetail.openModel}
            </Button>
          </div>
        </div>

        {/* The builder */}
        <div className="rounded border border-rule bg-paper p-4">
          <Eyebrow className="block mb-3">{copy.buildDetail.theBuilder}</Eyebrow>
          <div className="flex items-center gap-2.5 mb-2">
            {build.builder_avatar_url ? (
              <div className="relative size-9 rounded-full overflow-hidden shrink-0">
                <Image
                  src={build.builder_avatar_url}
                  alt={builderHandle} fill unoptimized className="object-cover" sizes="36px"
                />
              </div>
            ) : (
              <Avatar size="sm">{builderInitial}</Avatar>
            )}
            <div className="min-w-0">
              <p className="font-serif text-[14px] text-ink truncate leading-tight">
                {build.builder_display_name ?? build.builder_username}
              </p>
              <p className="font-mono text-[11px] text-ink-3 truncate">{builderHandle}</p>
            </div>
          </div>
          {build.builder_bio && (
            <p className="font-sans text-[12px] text-ink-2 mb-3 leading-relaxed line-clamp-2">
              {build.builder_bio}
            </p>
          )}
          <div className="flex flex-wrap gap-x-3 gap-y-1 font-mono text-[11px] text-ink-3">
            {build.builder_build_count != null && (
              <span><span className="text-ink font-medium">{build.builder_build_count}</span> builds</span>
            )}
            {build.builder_model_count != null && (
              <span><span className="text-ink font-medium">{build.builder_model_count}</span> models</span>
            )}
            {build.builder_followers != null && (
              <span><span className="text-ink font-medium">{build.builder_followers}</span> followers</span>
            )}
          </div>
        </div>

        {/* Other builds of this model */}
        {otherBuilds.length > 0 && (
          <div className="rounded border border-rule bg-paper p-4">
            <div className="flex items-baseline justify-between mb-3">
              <Eyebrow>{copy.buildDetail.otherBuilds}</Eyebrow>
              {typeof model?.build_count === 'number' && model.build_count > otherBuilds.length + 1 && (
                <Link
                  href={ROUTES.modelDetail(modelUsername, modelSlug)}
                  className="font-mono text-[11px] text-ink-3 hover:text-ink transition-colors"
                >
                  {copy.buildDetail.otherBuildsLink(model.build_count - 1)}
                </Link>
              )}
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {otherBuilds.slice(0, 6).map((b) => (
                <Link
                  key={b.id}
                  href={ROUTES.buildDetail(modelUsername, modelSlug, b.id)}
                  aria-label={`Build by @${b.builder_username}`}
                >
                  <CardActivityBuild
                    surface={surfaceFor(b.machine)}
                    photoUrl={b.photo_url}
                    handle={`@${b.builder_username}`}
                    machine={b.machine ?? undefined}
                    material={b.material ?? undefined}
                    when={relativeTime(b.created_at)}
                    className="hover:border-steel transition-colors"
                  />
                </Link>
              ))}
            </div>
          </div>
        )}

      </aside>
    </div>
  )
}
