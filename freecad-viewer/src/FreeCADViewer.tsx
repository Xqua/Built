'use client' // Next.js SSR guard — Three.js and OCCT require browser APIs

import React, { useRef, useEffect, useState, useImperativeHandle, forwardRef } from 'react'
import { Viewer } from './viewer'
import type { OcctInitOptions } from './tessellator'

export interface FreeCADViewerProps {
  /** URL of the FCStd, STEP, BRep, or IGES file to render. */
  url: string
  /** CSS width of the viewer container. Defaults to `'100%'`. */
  width?: string
  /** CSS height of the viewer container. Defaults to `'400px'`. */
  height?: string
  /** Additional CSS class applied to the outer `<div>`. */
  className?: string
  /** Called once the model has loaded and rendered successfully. */
  onLoad?: () => void
  /** Called when loading or tessellation fails. */
  onError?: (error: Error) => void
  /**
   * WASM loader options.  Use these to self-host the occt-import-js files
   * instead of loading them from the jsDelivr CDN.
   */
  occtOptions?: OcctInitOptions
  /** Show the "Drag to orbit · Scroll to zoom" hint. Defaults to `true`. */
  showControls?: boolean
  /** CSS background color/value for the container. Defaults to `'#0a0a0c'`. */
  background?: string
}

export interface FreeCADViewerHandle {
  /** Capture the current canvas frame as a Blob. Returns null if the viewer isn't ready. */
  captureSnapshot(type?: string, quality?: number): Promise<Blob | null>
}

type Status = 'idle' | 'loading' | 'loaded' | 'error'

/**
 * Drop-in React component for rendering FreeCAD FCStd files (and STEP, BRep,
 * IGES) in the browser using OpenCASCADE WASM and Three.js.
 *
 * @example
 * ```tsx
 * const viewerRef = useRef<FreeCADViewerHandle>(null)
 * <FreeCADViewer
 *   ref={viewerRef}
 *   url="/models/part.FCStd"
 *   width="100%"
 *   height="500px"
 *   onLoad={() => console.log('ready')}
 * />
 * ```
 */
export const FreeCADViewer = forwardRef<FreeCADViewerHandle, FreeCADViewerProps>(
  function FreeCADViewer({
    url,
    width = '100%',
    height = '400px',
    className,
    onLoad,
    onError,
    occtOptions,
    showControls = true,
    background = '#0a0a0c',
  }: FreeCADViewerProps, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<Viewer | null>(null)
  const [status, setStatus] = useState<Status>('idle')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  // Keep callbacks in refs so changing them never triggers a model reload.
  const onLoadRef = useRef(onLoad)
  const onErrorRef = useRef(onError)
  useEffect(() => { onLoadRef.current = onLoad }, [onLoad])
  useEffect(() => { onErrorRef.current = onError }, [onError])

  // Initialise the viewer once on mount; dispose on unmount.
  useEffect(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return

    const viewer = new Viewer(canvas, container)
    viewerRef.current = viewer

    return () => {
      viewer.dispose()
      viewerRef.current = null
    }
  }, [])

  // Load a new URL whenever `url` or `occtOptions` changes ONLY.
  // onLoad/onError are intentionally excluded from deps — they are read via
  // refs so the model never reloads just because the parent re-rendered.
  useEffect(() => {
    const viewer = viewerRef.current
    if (!viewer || !url) return

    let cancelled = false
    setStatus('loading')
    setErrorMsg(null)

    viewer
      .loadUrl(url, occtOptions)
      .then(() => {
        if (cancelled) return
        setStatus('loaded')
        onLoadRef.current?.()
      })
      .catch((err: unknown) => {
        if (cancelled) return
        const error = err instanceof Error ? err : new Error(String(err))
        setStatus('error')
        setErrorMsg(error.message)
        onErrorRef.current?.(error)
      })

    return () => {
      cancelled = true
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [url, occtOptions])

  useImperativeHandle(ref, () => ({
    async captureSnapshot(type = 'image/png', quality = 0.92): Promise<Blob | null> {
      const canvas = canvasRef.current
      if (!canvas) return null
      return new Promise((resolve) => {
        canvas.toBlob((blob) => resolve(blob), type, quality)
      })
    },
  }), [])

  return (
    <div
      ref={containerRef}
      className={className}
      style={{
        width,
        height,
        position: 'relative',
        background,
        borderRadius: '8px',
        overflow: 'hidden',
      }}
    >
      <canvas
        ref={canvasRef}
        style={{ width: '100%', height: '100%', display: 'block' }}
      />

      {status === 'loading' && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#aaa',
            fontSize: 14,
            pointerEvents: 'none',
          }}
        >
          Loading 3D model…
        </div>
      )}

      {status === 'error' && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#f87171',
            fontSize: 14,
            flexDirection: 'column',
            gap: 8,
            padding: '0 16px',
            textAlign: 'center',
            pointerEvents: 'none',
          }}
        >
          <span>Failed to load model</span>
          {errorMsg && (
            <span style={{ fontSize: 12, opacity: 0.7 }}>{errorMsg}</span>
          )}
        </div>
      )}

      {status === 'loaded' && showControls && (
        <div
          style={{
            position: 'absolute',
            bottom: 8,
            right: 8,
            fontSize: 11,
            color: '#555',
            pointerEvents: 'none',
            userSelect: 'none',
          }}
        >
          Drag to orbit · Scroll to zoom
        </div>
      )}
    </div>
  )
})
