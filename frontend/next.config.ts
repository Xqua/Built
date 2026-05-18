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
      // Local dev backend
      {
        protocol: 'http',
        hostname: 'localhost',
        port: '8001',
        pathname: '/ipfs/**',
      },
      // Production: NEXT_PUBLIC_INSTANCE_DOMAIN controls the hostname
      // Additional domains can be added here or via NEXT_PUBLIC_BUILT_API_URL
      {
        protocol: 'https',
        hostname: '*.built.social',
        pathname: '/ipfs/**',
      },
      // Allow any http/https host serving /ipfs/ paths (for federated instances).
      // Restricts to the /ipfs/ namespace to avoid proxying arbitrary content.
      {
        protocol: 'http',
        hostname: '**',
        pathname: '/ipfs/**',
      },
      {
        protocol: 'https',
        hostname: '**',
        pathname: '/ipfs/**',
      },
    ],
  },
}

export default bundleAnalyzer(nextConfig)
