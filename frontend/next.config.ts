import type { NextConfig } from 'next'
import path from 'path'

const nextConfig: NextConfig = {
  // Allow Turbopack to resolve @built/client which lives outside frontend/
  turbopack: {
    root: path.resolve(__dirname, '..'),
  },
  images: {
    remotePatterns: [
      {
        protocol: 'http',
        hostname: '**',
        pathname: '/ipfs/**',
      },
    ],
  },
}

export default nextConfig
