// use client: needs shadcn Tabs (Base UI controlled tabs)
"use client"

import { CardModelSummary, CardModelSummarySkeleton } from '@/components/cards/models/summary'
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs'
import { copy } from '@/lib/copy'

type Tab = 'models' | 'builds' | 'pinned'

interface Props {
  username: string
  models: unknown[]
  buildActivities: unknown[]
  pinnedModels: unknown[]
}

export function TabsActorProfile({ models, buildActivities, pinnedModels }: Props) {
  return (
    <Tabs defaultValue={"models" satisfies Tab} className="space-y-4">
      <TabsList variant="line" className="border-b border-border rounded-none w-full justify-start h-auto pb-0 p-0 gap-0">
        <TabsTrigger value={"models" satisfies Tab} className="rounded-none px-4 py-2">
          {copy.tabs.models}
        </TabsTrigger>
        <TabsTrigger value={"builds" satisfies Tab} className="rounded-none px-4 py-2">
          {copy.tabs.builds}
        </TabsTrigger>
        <TabsTrigger value={"pinned" satisfies Tab} className="rounded-none px-4 py-2">
          {copy.tabs.pinned}
        </TabsTrigger>
      </TabsList>

      <TabsContent value={"models" satisfies Tab}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {models.length === 0 ? (
            <p className="col-span-full text-sm text-muted-foreground">{copy.models.noModels}</p>
          ) : (
            models.map((model, i) => (
              <CardModelSummary key={i} model={model as Record<string, unknown>} />
            ))
          )}
        </div>
      </TabsContent>

      <TabsContent value={"builds" satisfies Tab}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {buildActivities.length === 0 ? (
            <p className="col-span-full text-sm text-muted-foreground">No builds yet.</p>
          ) : (
            buildActivities.map((activity, i) => (
              <BuildActivityCard key={i} activity={activity as Record<string, unknown>} />
            ))
          )}
        </div>
      </TabsContent>

      <TabsContent value={"pinned" satisfies Tab}>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {pinnedModels.length === 0 ? (
            <p className="col-span-full text-sm text-muted-foreground">No pinned models yet.</p>
          ) : (
            pinnedModels.map((model, i) => (
              <CardModelSummary key={i} model={model as Record<string, unknown>} />
            ))
          )}
        </div>
      </TabsContent>
    </Tabs>
  )
}

function BuildActivityCard({ activity }: { activity: Record<string, unknown> }) {
  const modelSlug = String(activity.model_slug ?? activity.object ?? '')
  const actorUsername = String(activity.actor_username ?? activity.actor ?? '')
  const photoUrl =
    typeof activity.photo_url === 'string' ? activity.photo_url : null
  const date =
    typeof activity.published === 'string'
      ? new Date(activity.published).toLocaleDateString()
      : ''

  return (
    <div className="rounded-xl border border-border overflow-hidden text-sm">
      {photoUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={photoUrl}
          alt="Build photo"
          className="w-full aspect-video object-cover"
        />
      )}
      <div className="p-3 space-y-1">
        {modelSlug && (
          <p className="font-medium truncate">
            {actorUsername}/{modelSlug}
          </p>
        )}
        {date && <p className="text-xs text-muted-foreground">{date}</p>}
      </div>
    </div>
  )
}

export function TabsActorProfileSkeleton() {
  return (
    <div className="space-y-4">
      <div className="flex border-b border-border">
        {['Models', 'Builds', 'Pinned'].map((label) => (
          <div key={label} className="px-4 py-2">
            <div className="h-4 w-12 rounded bg-muted animate-pulse" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <CardModelSummarySkeleton key={i} />
        ))}
      </div>
    </div>
  )
}
