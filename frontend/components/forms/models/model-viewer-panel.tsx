// use client: browser-only — URL.createObjectURL, FreeCADViewer ref, viewer load lifecycle
"use client"

import { useCallback, useEffect, useRef, useState } from 'react'
import Image from 'next/image'
import { FreeCADViewer } from '@built/freecad-viewer'
import type { FreeCADViewerHandle, GeoStats } from '@built/freecad-viewer'
import { Eyebrow } from '@/components/ui/eyebrow'
import { copy } from '@/lib/copy'

interface ModelViewerPanelProps {
  /** The user-selected file to preview. When null, shows an empty placeholder. */
  file: File | null
  /**
   * Called whenever a fresh snapshot is captured (initial load and Retake).
   * Publish uses this to upload a thumbnail; Remix can omit it.
   */
  onSnapshot?: (blob: Blob) => void
  /** Called once the viewer reports geometry stats. */
  onStats?: (stats: GeoStats) => void
  /** Override the empty-state label shown before a file is added. */
  emptyLabel?: string
  /** Override the panel height (CSS value). Defaults to '480px'. */
  height?: string
}

/**
 * 3D preview panel: wraps `FreeCADViewer` with an Eyebrow header, an automatic
 * snapshot on load, and a Retake snapshot strip. Lifetime-manages the
 * `URL.createObjectURL` for the file and the snapshot preview. Used by Publish
 * (where snapshots upload as thumbnails) and Remix (preview-only).
 */
export function ModelViewerPanel({
  file, onSnapshot, onStats, emptyLabel, height = '480px',
}: ModelViewerPanelProps) {
  const viewerRef = useRef<FreeCADViewerHandle>(null)
  const [objectUrl, setObjectUrl] = useState<string | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [snapshotLoading, setSnapshotLoading] = useState(false)

  // Build/refresh the viewer URL when the file changes.
  useEffect(() => {
    if (!file) {
      setObjectUrl(prev => { if (prev) URL.revokeObjectURL(prev); return null })
      setPreviewUrl(prev => { if (prev) URL.revokeObjectURL(prev); return null })
      return
    }
    const url = URL.createObjectURL(file)
    setObjectUrl(url)
    // The previous snapshot belongs to the old file — clear it.
    setPreviewUrl(prev => { if (prev) URL.revokeObjectURL(prev); return null })
    return () => { URL.revokeObjectURL(url) }
  }, [file])

  // Unmount cleanup for any preview URL.
  useEffect(() => () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const handleViewerLoad = useCallback(async () => {
    // Short delay lets the renderer settle before we grab the canvas.
    await new Promise<void>((r) => setTimeout(r, 300))
    if (!viewerRef.current) return
    const blob = await viewerRef.current.captureSnapshot({ width: 1024, height: 1024 })
    if (blob) {
      setPreviewUrl(prev => { if (prev) URL.revokeObjectURL(prev); return URL.createObjectURL(blob) })
      onSnapshot?.(blob)
    }
    const stats = viewerRef.current.getGeometryStats()
    if (stats) onStats?.(stats)
  }, [onSnapshot, onStats])

  async function handleRetakeSnapshot() {
    if (!viewerRef.current) return
    setSnapshotLoading(true)
    const blob = await viewerRef.current.captureSnapshot({ width: 1024, height: 1024 })
    if (blob) {
      setPreviewUrl(prev => { if (prev) URL.revokeObjectURL(prev); return URL.createObjectURL(blob) })
      onSnapshot?.(blob)
    }
    setSnapshotLoading(false)
  }

  return (
    <div className="border border-rule rounded overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 border-b border-rule bg-paper-2">
        <Eyebrow>{copy.publish.previewLabel}</Eyebrow>
        <span className="font-mono text-[10px] text-ink-3 uppercase tracking-wide">OCCT · auto-iso</span>
      </div>

      {objectUrl ? (
        <div className="flex flex-col" style={{ height }}>
          <div className="flex-1 min-h-0">
            <FreeCADViewer
              ref={viewerRef}
              url={objectUrl}
              width="100%"
              height="100%"
              background="#f2ede3"
              showControls={false}
              onLoad={handleViewerLoad}
              onError={(err) => console.error('Viewer error:', err)}
            />
          </div>
          {previewUrl && (
            <div className="shrink-0 flex items-center gap-3 px-3 py-2 border-t border-rule bg-paper-2">
              {/* Thumb with hover-zoom popover (CSS-only via group-hover). */}
              <div className="group relative shrink-0" style={{ width: 64, height: 64 }}>
                <Image
                  src={previewUrl}
                  alt="Thumbnail preview"
                  width={64}
                  height={64}
                  unoptimized
                  className="rounded ring-1 ring-rule object-cover cursor-zoom-in"
                  style={{ width: 64, height: 64 }}
                />
                <div
                  role="img"
                  aria-label="Zoomed snapshot preview"
                  className="
                    pointer-events-none absolute left-0 bottom-full mb-2 z-20
                    opacity-0 scale-95 origin-bottom-left
                    group-hover:opacity-100 group-hover:scale-100
                    transition-all duration-150
                    rounded border border-rule shadow-lg bg-paper overflow-hidden
                  "
                  style={{ width: 320, height: 320 }}
                >
                  <Image
                    src={previewUrl}
                    alt=""
                    width={320}
                    height={320}
                    unoptimized
                    className="block object-cover"
                    style={{ width: 320, height: 320 }}
                  />
                </div>
              </div>
              <div className="flex flex-col gap-1 min-w-0">
                <span className="font-mono text-[10px] uppercase tracking-wide text-ink-3">
                  Snapshot · used as thumbnail
                </span>
                <button
                  type="button"
                  onClick={handleRetakeSnapshot}
                  disabled={snapshotLoading}
                  className="self-start font-mono text-[11px] text-steel hover:opacity-70 disabled:opacity-40"
                >
                  {snapshotLoading ? 'Capturing…' : '↺ Retake snapshot'}
                </button>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex items-center justify-center bg-paper-2" style={{ height }}>
          <p className="text-xs text-ink-3 font-mono">
            {emptyLabel ?? 'Add a file to preview'}
          </p>
        </div>
      )}
    </div>
  )
}
