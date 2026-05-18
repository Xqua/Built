// Route: /search — model search results
import type { Metadata } from 'next'
import { searchModels } from '@built/client'
import { baseUrl } from '@/lib/sdk'
import { SearchClient } from './client'
import type { SearchOptions } from '@built/client'

interface PageProps {
  searchParams: Promise<{
    q?: string
    format?: string
    license?: string
    [key: string]: string | string[] | undefined
  }>
}

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const { q } = await searchParams
  return {
    title: q ? `"${q}" — Search — Built` : 'Search — Built',
    // Allow indexing of the empty search page (it's the main search entry point).
    // Individual result pages with query strings are indexed by default.
    robots: undefined,
  }
}

export default async function SearchPage({ searchParams }: PageProps) {
  const { q, format, license } = await searchParams
  const query = typeof q === 'string' ? q : ''

  let initialResults: unknown = null

  if (query) {
    try {
      const opts: SearchOptions = {
        format: typeof format === 'string' ? format : undefined,
        license: typeof license === 'string' ? license : undefined,
        page_size: 20,
      }
      const { data } = await searchModels(baseUrl, query, opts)
      initialResults = data ?? null
    } catch {
      // Backend unreachable at build time — client will refetch
    }
  }

  return (
    <SearchClient
      query={query}
      format={typeof format === 'string' ? format : undefined}
      license={typeof license === 'string' ? license : undefined}
      initialResults={initialResults}
    />
  )
}
