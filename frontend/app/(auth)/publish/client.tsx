// use client: file upload, form state, drag-and-drop, TanStack Query mutation
"use client"

import { useCallback, useEffect, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { UploadIcon } from 'lucide-react'
import dynamic from 'next/dynamic'
import { Skeleton } from '@/components/ui/skeleton'
import { usePublishModel } from '@/lib/queries/models'
import { FreeCADViewer } from '@built/freecad-viewer'
import type { FreeCADViewerHandle } from '@built/freecad-viewer'

// Lazy-load the publish form (pulls in react-hook-form + zod resolver, ~73 KB gz).
// It only renders after a file has been selected, so it is never part of the initial JS.
const FormModelPublish = dynamic(
  () => import('@/components/forms/models/publish').then((m) => ({ default: m.FormModelPublish })),
  {
    loading: () => <Skeleton className="h-64 w-full rounded-xl" />,
  },
)
import { ROUTES } from '@/lib/constants'
import { copy } from '@/lib/copy'
import { cn } from '@/lib/utils'

interface Props {
  token: string
  username: string
}

export function PublishClient({ token, username }: Props) {
  const router = useRouter()
  const [file, setFile] = useState<File | null>(null)
  const [dragActive, setDragActive] = useState(false)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const viewerRef = useRef<FreeCADViewerHandle>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [thumbnailBlob, setThumbnailBlob] = useState<Blob | null>(null)
  const [objectUrl, setObjectUrl] = useState<string | null>(null)
  const [viewerVisible, setViewerVisible] = useState(false)
  const [snapshotLoading, setSnapshotLoading] = useState(false)

  const { mutateAsync: publishModel } = usePublishModel()

  // Cleanup object URLs on unmount to avoid memory leaks.
  useEffect(() => {
    return () => {
      if (objectUrl) URL.revokeObjectURL(objectUrl)
      if (previewUrl) URL.revokeObjectURL(previewUrl)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  function acceptFile(f: File) {
    setFile(f)
    // Revoke any previous object URL before creating a new one.
    if (objectUrl) URL.revokeObjectURL(objectUrl)
    const url = URL.createObjectURL(f)
    setObjectUrl(url)
    setViewerVisible(true)
    setPreviewUrl(null)
    setThumbnailBlob(null)
  }

  function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (f) acceptFile(f)
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragActive(false)
    const f = e.dataTransfer.files?.[0]
    if (f) acceptFile(f)
  }

  function handleDragOver(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragActive(true)
  }

  function handleDragLeave() {
    setDragActive(false)
  }

  function handleDropZoneClick() {
    inputRef.current?.click()
  }

  const handleViewerLoad = useCallback(async () => {
    // Small delay to let Three.js finish the first render frame.
    await new Promise<void>((r) => setTimeout(r, 300))
    if (!viewerRef.current) return
    const blob = await viewerRef.current.captureSnapshot()
    if (blob) {
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev)
        return URL.createObjectURL(blob)
      })
      setThumbnailBlob(blob)
    }
  }, [])

  async function handleRetakeSnapshot() {
    if (!viewerRef.current) return
    setSnapshotLoading(true)
    const blob = await viewerRef.current.captureSnapshot()
    if (blob) {
      setPreviewUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev)
        return URL.createObjectURL(blob)
      })
      setThumbnailBlob(blob)
    }
    setSnapshotLoading(false)
  }

  async function handlePublish(data: {
    file: File
    name: string
    description?: string
    license: string
    tags?: string
  }) {
    const result = await publishModel({
      ...data,
      token,
      username,
      thumbnail: thumbnailBlob ?? undefined,
    })

    // Extract slug from the response URL: /users/{username}/{slug}
    const responseData = result.data as Record<string, unknown> | undefined
    const url = responseData?.url as string | undefined
    let slug: string | undefined

    if (url) {
      const parts = url.split('/')
      slug = parts[parts.length - 1]
    }

    setSuccessMessage(copy.models.publishSuccess)

    if (slug) {
      // Brief pause so the user sees the success state
      await new Promise((r) => setTimeout(r, 800))
      router.push(ROUTES.modelDetail(username, slug))
    }
  }

  return (
    <div className="mx-auto w-full max-w-xl px-4 py-10 space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{copy.models.publishTitle}</h1>
        <p className="text-sm text-muted-foreground">{copy.models.publishSubtitle}</p>
      </div>

      {successMessage && (
        <div className="rounded-lg border border-green-500/30 bg-green-500/10 px-4 py-3 text-sm text-green-600 dark:text-green-400">
          {successMessage}
        </div>
      )}

      {/* Phase A: drop zone */}
      {!file && (
        <>
          <div
            role="button"
            tabIndex={0}
            aria-label="Upload FCStd file"
            onClick={handleDropZoneClick}
            onKeyDown={(e) => e.key === 'Enter' && handleDropZoneClick()}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            className={cn(
              'flex flex-col items-center justify-center gap-4 rounded-xl border-2 border-dashed px-6 py-16 text-center cursor-pointer transition-colors',
              dragActive
                ? 'border-primary bg-primary/5'
                : 'border-border hover:border-primary/50 hover:bg-muted/30',
            )}
          >
            <UploadIcon className="size-10 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              {dragActive ? copy.models.dropZoneActive : copy.models.dropZoneLabel}
            </p>
          </div>

          {/* Hidden file input */}
          <input
            ref={inputRef}
            type="file"
            accept=".FCStd,.fcstd"
            className="sr-only"
            onChange={handleInputChange}
            aria-hidden="true"
          />
        </>
      )}

      {/* Phase B: 3D viewer + thumbnail preview */}
      {viewerVisible && objectUrl && (
        <div className="flex flex-col gap-3">
          {/* 3D preview */}
          <div className="relative rounded-xl overflow-hidden" style={{ aspectRatio: '16/9' }}>
            <FreeCADViewer
              ref={viewerRef}
              url={objectUrl}
              width="100%"
              height="100%"
              background="#18181b"
              showControls
              onLoad={handleViewerLoad}
              onError={(err) => console.error('Viewer error:', err)}
            />
          </div>

          {/* Thumbnail preview + retake */}
          <div className="flex items-center gap-4">
            {previewUrl ? (
              <>
                <img
                  src={previewUrl}
                  alt="Model thumbnail"
                  className="h-16 w-24 rounded-lg object-cover ring-1 ring-white/10"
                />
                <div className="flex flex-col gap-1">
                  <p className="text-xs text-muted-foreground">Thumbnail preview</p>
                  <button
                    type="button"
                    onClick={handleRetakeSnapshot}
                    disabled={snapshotLoading}
                    className="text-xs text-blue-400 hover:text-blue-300 disabled:opacity-50"
                  >
                    {snapshotLoading ? 'Capturing…' : '↺ Retake snapshot'}
                  </button>
                </div>
              </>
            ) : (
              <p className="text-xs text-muted-foreground">Loading preview…</p>
            )}
          </div>
        </div>
      )}

      {/* Phase C: metadata form */}
      {file && (
        <FormModelPublish file={file} onSubmit={handlePublish} />
      )}
    </div>
  )
}
