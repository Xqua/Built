import type { NextConfig } from 'next'
import path from 'path'
import withBundleAnalyzer from '@next/bundle-analyzer'

const bundleAnalyzer = withBundleAnalyzer({
  enabled: process.env.ANALYZE === 'true',
})

const nextConfig: NextConfig = {
  // Allow Turbopack to resolve @built/client which lives outside frontend/
  turbopack: {
    root: path.resolve(__dirname, '..'),
  },
  images: {
    remotePatterns: [
      // Dev: nginx proxy serving all *.built.local instances and their IPFS gateways
      {
        protocol: 'http',
        hostname: '*.built.local',
        port: '8080',
        pathname: '/**',
      },
      // Production: wildcard subdomain (e.g. built.social, *.built.club)
      {
        protocol: 'https',
        hostname: '*.built.social',
        pathname: '/**',
      },
      // Federation: any HTTPS instance serving /ipfs/ paths
      {
        protocol: 'https',
        hostname: '**',
        pathname: '/ipfs/**',
      },
      // Federation: any HTTP instance serving /ipfs/ paths (for dev/test federations)
      {
        protocol: 'http',
        hostname: '**',
        pathname: '/ipfs/**',
      },
    ],
  },
}

export default bundleAnalyzer(nextConfig)
