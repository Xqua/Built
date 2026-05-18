'use client'
// use client: next/dynamic with ssr: false must live in a Client Component

import dynamic from 'next/dynamic'
import { ModelViewerSkeleton } from './model-viewer-skeleton'

interface ModelViewerProps {
  fileUrl: string
  thumbnailUrl?: string
}

const ModelViewerImpl = dynamic(
  () => import('./model-viewer-impl'),
  {
    ssr: false,
    loading: () => <ModelViewerSkeleton />,
  }
)

export function ModelViewer({ fileUrl, thumbnailUrl }: ModelViewerProps) {
  return <ModelViewerImpl fileUrl={fileUrl} thumbnailUrl={thumbnailUrl} />
}
