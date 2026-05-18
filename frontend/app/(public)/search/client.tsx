// use client: needs useState for search input, filter dropdowns, and onChange handlers
"use client"

import { useState, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useSearch } from '@/lib/queries/search'
import { CardModelSummary, CardModelSummarySkeleton } from '@/components/cards/models/summary'
import { Button } from '@/components/ui/button'
import { ROUTES, MODEL_FORMATS, SPDX_COMMON } from '@/lib/constants'
import { copy } from '@/lib/copy'

interface Props {
  query: string
  format?: string
  license?: string
  initialResults: unknown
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

export function SearchClient({ query: initialQuery, format: initialFormat, license: initialLicense, initialResults }: Props) {
  const router = useRouter()

  const [q, setQ] = useState(initialQuery)
  const [format, setFormat] = useState(initialFormat ?? '')
  const [license, setLicense] = useState(initialLicense ?? '')

  // Sync URL params → local state when they change (e.g. back/forward navigation)
  useEffect(() => {
    setQ(initialQuery)
    setFormat(initialFormat ?? '')
    setLicense(initialLicense ?? '')
  }, [initialQuery, initialFormat, initialLicense])

  const { data: resultsData, isLoading, isFetching } = useSearch(
    {
      q,
      format: format || undefined,
      license: license || undefined,
      page_size: 20,
    },
    { initialData: q === initialQuery ? initialResults : undefined },
  )

  const results =
    resultsData && typeof resultsData === 'object' && 'data' in (resultsData as object)
      ? (resultsData as { data: unknown }).data
      : resultsData

  const items = extractItems(results)
  const total = extractTotal(results)

  function handleSearch(e: React.FormEvent) {
    e.preventDefault()
    const params = new URLSearchParams()
    if (q) params.set('q', q)
    if (format) params.set('format', format)
    if (license) params.set('license', license)
    router.push(`${ROUTES.search}?${params.toString()}`)
  }

  function handleClearFilters() {
    setFormat('')
    setLicense('')
    const params = new URLSearchParams()
    if (q) params.set('q', q)
    router.push(`${ROUTES.search}?${params.toString()}`)
  }

  const hasActiveFilters = !!format || !!license
  const showResults = q.length > 0
  const showEmpty = showResults && !isLoading && items.length === 0

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      {/* Search form */}
      <form onSubmit={handleSearch} className="space-y-3">
        <div className="flex gap-2">
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={copy.search.placeholder}
            className="flex-1 h-9 rounded-lg border border-border bg-background px-3 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
          <Button type="submit" size="sm">
            Search
          </Button>
        </div>

        {/* Filters */}
        <div className="flex flex-wrap gap-2 items-center">
          <select
            value={format}
            onChange={(e) => setFormat(e.target.value)}
            className="h-8 rounded-lg border border-border bg-background px-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            aria-label={copy.search.formatLabel}
          >
            <option value="">{copy.search.allFormats}</option>
            {MODEL_FORMATS.map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>

          <select
            value={license}
            onChange={(e) => setLicense(e.target.value)}
            className="h-8 rounded-lg border border-border bg-background px-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            aria-label={copy.search.licenseLabel}
          >
            <option value="">{copy.search.allLicenses}</option>
            {SPDX_COMMON.map((l) => (
              <option key={l} value={l}>{l}</option>
            ))}
          </select>

          {hasActiveFilters && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleClearFilters}
            >
              {copy.common.clearFilters}
            </Button>
          )}
        </div>
      </form>

      {/* Result count */}
      {showResults && !isLoading && total !== null && (
        <p className="text-sm text-muted-foreground">
          {copy.models.resultsCount(total)}
        </p>
      )}

      {/* Loading skeletons */}
      {(isLoading || (isFetching && items.length === 0)) && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => (
            <CardModelSummarySkeleton key={i} />
          ))}
        </div>
      )}

      {/* Results grid */}
      {!isLoading && items.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {items.map((model, i) => (
            <CardModelSummary key={i} model={model as Record<string, unknown>} />
          ))}
        </div>
      )}

      {/* Empty state */}
      {showEmpty && (
        <div className="py-16 text-center space-y-3">
          <p className="text-muted-foreground">
            {copy.models.noResults(q)}
          </p>
          {hasActiveFilters && (
            <Link
              href={`${ROUTES.search}?q=${encodeURIComponent(q)}`}
              className="text-sm text-primary underline underline-offset-4"
            >
              {copy.common.clearFilters}
            </Link>
          )}
        </div>
      )}

      {/* Default empty state — no query */}
      {!showResults && (
        <div className="py-16 text-center">
          <p className="text-muted-foreground">Enter a search term to find models.</p>
        </div>
      )}
    </div>
  )
}
