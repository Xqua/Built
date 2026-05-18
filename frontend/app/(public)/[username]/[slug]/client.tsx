// use client: needs useState for version selector and onClick handlers
"use client"

import { useState } from 'react'
import Link from 'next/link'
import dynamic from 'next/dynamic'
import { useModel, useModelBuilds } from '@/lib/queries/models'
import { useActor } from '@/lib/queries/actors'
import { CardModelDetailHeader } from '@/components/cards/models/detail-header'
import { CardModelSummarySkeleton } from '@/components/cards/models/summary'
import { ButtonModelPin } from '@/components/buttons/models/pin'

// Lazy-load the "I built this" dialog — it includes react-hook-form + zod (~73 KB gz).
// It is only opened on explicit user interaction, so it is never part of the initial JS.
const DialogModelBuilt = dynamic(
  () => import('@/components/dialogs/models/built').then((m) => ({ default: m.DialogModelBuilt })),
  { ssr: false },
)
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Separator } from '@/components/ui/separator'
import { baseUrl } from '@/lib/sdk'
import { copy } from '@/lib/copy'
import { ROUTES } from '@/lib/constants'
import { ModelViewer } from '@/components/viewer/model-viewer'
import { CardBuildActivity } from '@/components/cards/activity/build'
import type { BuildItem } from '@/components/cards/activity/build'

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

export function ModelDetailClient({ username, slug, initialModel, initialActor, token, builderUsername }: Props) {
  const [builtDialogOpen, setBuiltDialogOpen] = useState(false)

  const { data: modelData, isLoading: modelLoading } = useModel(username, slug, {
    initialData: initialModel,
  })
  const { data: actorData } = useActor(username, { initialData: initialActor })
  const { data: buildsData } = useModelBuilds(username, slug)

  const model =
    modelData && typeof modelData === 'object' && 'data' in (modelData as object)
      ? (modelData as { data: Record<string, unknown> }).data
      : (modelData as Record<string, unknown> | undefined)

  const actor =
    actorData && typeof actorData === 'object' && 'data' in (actorData as object)
      ? (actorData as { data: Record<string, unknown> }).data
      : (actorData as Record<string, unknown> | undefined)

  if (modelLoading && !model) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
        <CardModelSummarySkeleton />
      </div>
    )
  }

  if (!model) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-8">
        <p className="text-muted-foreground">Model not found.</p>
      </div>
    )
  }

  const modelName = safeStr(model.name, slug)
  const description = safeStr(model.description)
  const fileSize = model.file_size != null ? Number(model.file_size) : null
  const contentHash = safeStr(model.content_hash)
  const derivedFrom = safeStr(model.derived_from)
  const remixCount = safeNum(model.remix_count ?? model.remixes_count)
  const buildCount = safeNum(model.built_count ?? model.build_count)
  const pinCount = safeNum(model.pin_count ?? model.pins_count)

  // Extract CID from file_url (may be kubo-internal URL or ipfs:// URI) and
  // rewrite to the public-facing backend gateway so the browser can fetch it.
  const rawFileUrl = safeStr(model.file_url)
  const cidMatch = rawFileUrl.match(/\/ipfs\/([A-Za-z0-9]+)/) ?? rawFileUrl.match(/^ipfs:\/\/([A-Za-z0-9]+)/)
  const latestCid = cidMatch ? cidMatch[1] : safeStr(model.latest_cid ?? model.cid)
  const downloadUrl = latestCid ? `${baseUrl}/ipfs/${latestCid}` : null

  const builds = Array.isArray((buildsData as Record<string, unknown> | undefined)?.builds)
    ? ((buildsData as Record<string, unknown>).builds as BuildItem[])
    : []

  // Parameters — expect an object or array
  const parameters: Array<{ name: string; value: unknown }> = (() => {
    const raw = model.parameters
    if (!raw || typeof raw !== 'object') return []
    if (Array.isArray(raw)) return raw as Array<{ name: string; value: unknown }>
    return Object.entries(raw as Record<string, unknown>).map(([name, value]) => ({
      name,
      value,
    }))
  })()

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
      {/* Header */}
      {actor ? (
        <CardModelDetailHeader model={model} actor={actor} />
      ) : (
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold">{modelName}</h1>
          <p className="text-sm text-muted-foreground">@{username}</p>
        </div>
      )}

      <Separator />

      {/* 3D viewer */}
      {downloadUrl ? (
        <ModelViewer fileUrl={downloadUrl} thumbnailUrl={safeStr(model.thumbnail_url) || undefined} />
      ) : (
        <div
          data-testid="viewer-placeholder"
          className="relative w-full overflow-hidden rounded-xl bg-zinc-900 text-zinc-400 flex items-center justify-center"
          style={{ aspectRatio: '16/9' }}
        >
          <span className="text-sm">{copy.models.viewerPlaceholder}</span>
        </div>
      )}

      {/* Description */}
      {description && (
        <div className="prose prose-sm dark:prose-invert max-w-none">
          <p>{description}</p>
        </div>
      )}

      {/* Parameters */}
      {parameters.length > 0 && (
        <section className="space-y-2">
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
            Parameters
          </h2>
          <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
            {parameters.map((p) => (
              <div key={p.name} className="contents">
                <dt className="text-muted-foreground font-mono">{p.name}</dt>
                <dd className="font-mono">{String(p.value)}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      {/* File metadata */}
      {(fileSize !== null || contentHash) && (
        <section className="space-y-1 text-sm text-muted-foreground">
          {fileSize !== null && (
            <p>Size: {(fileSize / 1024).toFixed(1)} KB</p>
          )}
          {contentHash && (
            <p className="font-mono truncate">
              Hash: {contentHash.slice(0, 16)}…
            </p>
          )}
        </section>
      )}

      <Separator />

      {/* Build count + action + pin + remix */}
      <section className="flex flex-wrap items-center gap-3">
        <p className="text-sm text-muted-foreground flex-1">
          {copy.models.buildCount(buildCount)}
        </p>

        {token && builderUsername ? (
          <Button
            variant="outline"
            size="sm"
            onClick={() => setBuiltDialogOpen(true)}
          >
            {copy.models.iBuiltThis}
          </Button>
        ) : (
          <Button variant="outline" size="sm" nativeButton={false} nativeButton={false} render={<Link href={ROUTES.signin} />}>
            {copy.models.iBuiltThis}
          </Button>
        )}

        <ButtonModelPin
          authorUsername={username}
          modelSlug={slug}
          pinCount={pinCount}
          token={token}
        />

        <Button variant="outline" size="sm" nativeButton={false} nativeButton={false} render={<Link href={ROUTES.remix(username, slug)} />}>
          {copy.models.remixButton}
        </Button>
      </section>

      {token && builderUsername && (
        <DialogModelBuilt
          modelSlug={slug}
          authorUsername={username}
          token={token}
          builderUsername={builderUsername}
          open={builtDialogOpen}
          onOpenChange={setBuiltDialogOpen}
        />
      )}

      {/* Builds */}
      {builds.length > 0 && (
        <section className="mt-8">
          <h2 className="text-lg font-semibold mb-4">
            {copy.models.buildCount(builds.length)}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {builds.map((build, i) => (
              <CardBuildActivity key={i} build={build} />
            ))}
          </div>
        </section>
      )}

      {/* Lineage */}
      {(derivedFrom || remixCount > 0) && (
        <section className="space-y-1 text-sm">
          {derivedFrom && (
            <p className="text-muted-foreground">
              {copy.models.remixedFrom(derivedFrom)}
            </p>
          )}
          {remixCount > 0 && (
            <p className="text-muted-foreground">
              {copy.models.remixCount(remixCount)}
            </p>
          )}
        </section>
      )}

      {/* Download */}
      {downloadUrl && (
        <div>
          <a
            href={downloadUrl}
            download={`${slug}.FCStd`}
            className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-transparent bg-primary px-2.5 text-sm font-medium text-primary-foreground transition-all hover:opacity-90"
          >
            {copy.models.download}
          </a>
        </div>
      )}
    </div>
  )
}
