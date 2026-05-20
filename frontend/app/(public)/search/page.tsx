// Route: /search — model search results
import type { Metadata } from 'next'
import { searchModels } from '@/lib/sdk'
import type { SearchOptions } from '@/lib/sdk'
import { SearchClient } from './client'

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
    title: q ? `"${q}" — Search` : 'Browse models',
    // Allow indexing of the empty search page (it's the main search entry point).
    // Individual result pages with query strings are indexed by default.
    robots: undefined,
    openGraph: {
      title: q ? `"${q}" — Browse` : 'Browse models',
      images: [{ url: '/og-default.png' }],
    },
  }
}

export default async function SearchPage({ searchParams }: PageProps) {
  const { q, format, license } = await searchParams
  const query = typeof q === 'string' ? q : ''
  // URL params may be a single string or repeated strings array
  const formatArr = Array.isArray(format) ? format : format ? [format] : []
  const licenseArr = Array.isArray(license) ? license : license ? [license] : []

  let initialResults: unknown = null
  let initialFreshModels: unknown = null

  if (query) {
    try {
      // SSR prefetch with first selected values (client re-fetches with full multi-select)
      const opts: SearchOptions = {
        format: formatArr[0],
        license: licenseArr[0],
        page_size: 20,
      }
      const { data } = await searchModels(query, opts)
      initialResults = data ?? null
    } catch {
      // Backend unreachable at build time — client will refetch
    }
  } else {
    // Landing state: prefetch fresh models for "Just published" strip
    try {
      const { data } = await searchModels('', { page_size: 6 })
      initialFreshModels = data ?? null
    } catch { /* client will refetch */ }
  }

  return (
    <SearchClient
      query={query}
      format={formatArr[0]}
      license={licenseArr[0]}
      initialResults={initialResults}
      initialFreshModels={initialFreshModels}
    />
  )
}
