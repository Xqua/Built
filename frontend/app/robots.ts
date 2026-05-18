import type { MetadataRoute } from 'next'

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: '*',
      allow: '/',
      disallow: ['/auth/', '/api/'],
    },
    sitemap: `${process.env.NEXT_PUBLIC_BUILT_API_URL ?? 'http://localhost:3001'}/sitemap.xml`,
  }
}
