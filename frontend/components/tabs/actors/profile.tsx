// use client: needs useState for active tab
"use client"

import { useState } from 'react'
import { CardModelSummary, CardModelSummarySkeleton } from '@/components/cards/models/summary'
import { copy } from '@/lib/copy'

type Tab = 'models' | 'builds' | 'pinned'

interface Props {
  username: string
  models: unknown[]
  buildActivities: unknown[]
  pinnedModels: unknown[]
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={[
        'px-4 py-2 text-sm font-medium border-b-2 transition-colors',
        active
          ? 'border-foreground text-foreground'
          : 'border-transparent text-muted-foreground hover:text-foreground',
      ].join(' ')}
    >
      {children}
    </button>
  )
}

export function TabsActorProfile({ models, buildActivities, pinnedModels }: Props) {
  const [activeTab, setActiveTab] = useState<Tab>('models')

  return (
    <div className="space-y-4">
      {/* Tab bar */}
      <div className="flex border-b border-border">
        <TabButton active={activeTab === 'models'} onClick={() => setActiveTab('models')}>
          {copy.tabs.models}
        </TabButton>
        <TabButton active={activeTab === 'builds'} onClick={() => setActiveTab('builds')}>
          {copy.tabs.builds}
        </TabButton>
        <TabButton active={activeTab === 'pinned'} onClick={() => setActiveTab('pinned')}>
          {copy.tabs.pinned}
        </TabButton>
      </div>

      {/* Tab panels */}
      {activeTab === 'models' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {models.length === 0 ? (
            <p className="col-span-full text-sm text-muted-foreground">{copy.models.noModels}</p>
          ) : (
            models.map((model, i) => (
              <CardModelSummary key={i} model={model as Record<string, unknown>} />
            ))
          )}
        </div>
      )}

      {activeTab === 'builds' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {buildActivities.length === 0 ? (
            <p className="col-span-full text-sm text-muted-foreground">No builds yet.</p>
          ) : (
            buildActivities.map((activity, i) => (
              <BuildActivityCard key={i} activity={activity as Record<string, unknown>} />
            ))
          )}
        </div>
      )}

      {activeTab === 'pinned' && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {pinnedModels.length === 0 ? (
            <p className="col-span-full text-sm text-muted-foreground">No pinned models yet.</p>
          ) : (
            pinnedModels.map((model, i) => (
              <CardModelSummary key={i} model={model as Record<string, unknown>} />
            ))
          )}
        </div>
      )}
    </div>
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
