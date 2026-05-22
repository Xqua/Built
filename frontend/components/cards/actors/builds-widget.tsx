// use client: TanStack Query hook
"use client"

import Link from 'next/link'
import { useActorBuiltList } from '@/lib/queries/actors'
import { copy } from '@/lib/copy'
import { ROUTES } from '@/lib/constants'

interface Props {
  username: string
}

export function ActorBuildsWidget({ username }: Props) {
  const { data: buildsData } = useActorBuiltList(username)

  const builds: Array<Record<string, unknown>> = (() => {
    if (!buildsData || typeof buildsData !== 'object') return []
    const payload = 'data' in (buildsData as object)
      ? (buildsData as { data: unknown }).data
      : buildsData
    if (!payload || typeof payload !== 'object') return []
    const arr = (payload as Record<string, unknown>).builds ?? (payload as Record<string, unknown>).orderedItems
    return Array.isArray(arr) ? (arr as Array<Record<string, unknown>>) : []
  })()

  return (
    <div className="border border-rule rounded bg-paper">
      <header className="px-4 py-3 border-b border-rule-soft flex items-baseline justify-between">
        <span className="font-mono text-[11px] uppercase tracking-[0.1em] text-ink-3">
          {copy.timeline.yourBuilds}
        </span>
        <Link
          href={`/${username}`}
          className="font-mono text-[11px] text-ink-3 hover:text-ink transition-colors"
        >
          {copy.timeline.yourBuildsSeeAll}
        </Link>
      </header>

      {builds.length === 0 ? (
        <div className="px-4 py-5 text-center">
          <p className="font-mono text-[11px] text-ink-3">{copy.timeline.yourBuildsEmpty}</p>
        </div>
      ) : (
        <ul className="divide-y divide-rule-soft">
          {builds.slice(0, 3).map((b, i) => {
            const modelTitle = String(b.model_title ?? b.title ?? 'Untitled')
            const modelSlug = String(b.model_slug ?? '')
            const modelUsername = String(b.model_author_username ?? b.author_username ?? username)
            const href = modelSlug ? `/${modelUsername}/${modelSlug}` : ROUTES.actorProfile(username)

            return (
              <li key={i} className="px-4 py-2.5">
                <Link href={href} className="block group">
                  <p className="text-[13px] text-ink group-hover:text-steel truncate transition-colors">
                    {modelTitle}
                  </p>
                  <p className="font-mono text-[11px] text-ink-3 mt-0.5">
                    by @{modelUsername}
                  </p>
                </Link>
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
