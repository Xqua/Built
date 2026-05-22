'use client' // Next.js SSR guard — Three.js and OCCT require browser APIs

import React, { useRef, useEffect, useState, useImperativeHandle, forwardRef } from 'react'
import * as THREE from 'three'
import { Viewer } from './viewer'
import type { ViewMode } from './viewer'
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
  /** Show the view-mode switcher (illustrated / wireframe / shaded). Defaults to `true`. */
  showViewModes?: boolean
  /** Initial view mode. Defaults to `'illustrated'`. */
  initialViewMode?: ViewMode
}

/** Geometry stats computed client-side from the loaded Three.js mesh. */
export interface GeoStats {
  /** Bounding box dimensions in mm (FreeCAD native units: X, Y, Z). */
  bbox: { x: number; y: number; z: number }
  /** Volume in cm³ computed from the triangle mesh (exact for watertight solids). */
  volume_cm3: number
}

export interface FreeCADViewerHandle {
  /**
   * Capture the current canvas frame as a Blob. Returns null if the viewer
   * isn't ready. Pass `width`/`height` to render at a higher resolution than
   * the current canvas (useful for thumbnails / hover-zoom previews); the
   * renderer is restored to its previous size before this resolves.
   */
  captureSnapshot(opts?: {
    type?: string
    quality?: number
    width?: number
    height?: number
  }): Promise<Blob | null>
  /**
   * Return bounding-box dimensions and volume once a model is loaded.
   * Returns null if no model has loaded yet or the group is empty.
   */
  getGeometryStats(): GeoStats | null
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
    background = '#f2ede3',
    showViewModes = true,
    initialViewMode = 'illustrated',
  }: FreeCADViewerProps, ref) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const viewerRef = useRef<Viewer | null>(null)
  const [status, setStatus] = useState<Status>('idle')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [viewMode, setViewMode] = useState<ViewMode>(initialViewMode)

  // Apply view mode whenever it changes (and after model loads)
  useEffect(() => {
    if (viewerRef.current && status === 'loaded') {
      viewerRef.current.setViewMode(viewMode)
    }
  }, [viewMode, status])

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
    async captureSnapshot(opts: {
      type?: string
      quality?: number
      width?: number
      height?: number
    } = {}): Promise<Blob | null> {
      const canvas = canvasRef.current
      const viewer = viewerRef.current
      if (!canvas) return null
      const { type = 'image/png', quality = 0.92, width, height } = opts

      // Fast path: capture at current canvas resolution.
      if (!viewer || !width || !height) {
        return new Promise((resolve) => {
          canvas.toBlob((blob) => resolve(blob), type, quality)
        })
      }

      // Hi-res path: temporarily resize the renderer, re-render, capture,
      // then restore. We snapshot a few mutable bits of WebGL state and put
      // them back so the live viewer is undisturbed.
      const prevSize = new THREE.Vector2()
      viewer.renderer.getSize(prevSize)
      const prevPixelRatio = viewer.renderer.getPixelRatio()
      const prevAspect = viewer.camera.aspect

      viewer.renderer.setPixelRatio(1)
      viewer.renderer.setSize(width, height, false)
      viewer.camera.aspect = width / height
      viewer.camera.updateProjectionMatrix()
      viewer.renderer.render(viewer.scene, viewer.camera)

      const blob = await new Promise<Blob | null>((resolve) => {
        canvas.toBlob((b) => resolve(b), type, quality)
      })

      // Restore.
      viewer.renderer.setPixelRatio(prevPixelRatio)
      viewer.renderer.setSize(prevSize.x, prevSize.y, false)
      viewer.camera.aspect = prevAspect
      viewer.camera.updateProjectionMatrix()
      return blob
    },

    getGeometryStats(): GeoStats | null {
      const viewer = viewerRef.current
      if (!viewer || viewer.modelGroup.children.length === 0) return null

      // Collect all BufferGeometries under modelGroup, transformed into
      // model-group local space (undoing the -PI/2 X rotation so we get
      // FreeCAD-native mm coordinates).
      viewer.modelGroup.updateWorldMatrix(true, true)
      const invGroup = viewer.modelGroup.matrixWorld.clone().invert()

      const localBox = new THREE.Box3()
      let totalVolumeMm3 = 0

      viewer.modelGroup.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        if (!mesh.isMesh || !mesh.geometry) return
        const geo = mesh.geometry as THREE.BufferGeometry
        const posAttr = geo.attributes['position'] as THREE.BufferAttribute | undefined
        if (!posAttr) return

        // Transform matrix: world → group-local
        mesh.updateWorldMatrix(true, false)
        const localMatrix = invGroup.clone().multiply(mesh.matrixWorld)

        // Bounding box in group-local space
        const geoBBox = new THREE.Box3().setFromBufferAttribute(posAttr)
        geoBBox.applyMatrix4(localMatrix)
        localBox.union(geoBBox)

        // Signed-tetrahedra volume (works for watertight meshes)
        const index = geo.index
        const vA = new THREE.Vector3()
        const vB = new THREE.Vector3()
        const vC = new THREE.Vector3()

        const iterate = (a: number, b: number, c: number) => {
          vA.fromBufferAttribute(posAttr, a).applyMatrix4(localMatrix)
          vB.fromBufferAttribute(posAttr, b).applyMatrix4(localMatrix)
          vC.fromBufferAttribute(posAttr, c).applyMatrix4(localMatrix)
          // v1 · (v2 × v3) / 6
          totalVolumeMm3 += vA.dot(vB.clone().cross(vC)) / 6
        }

        if (index) {
          for (let i = 0; i < index.count; i += 3) {
            iterate(index.getX(i), index.getX(i + 1), index.getX(i + 2))
          }
        } else {
          for (let i = 0; i < posAttr.count; i += 3) {
            iterate(i, i + 1, i + 2)
          }
        }
      })

      if (localBox.isEmpty()) return null

      const size = new THREE.Vector3()
      localBox.getSize(size)

      return {
        // size.x = FreeCAD X, size.y = FreeCAD Z (height), size.z = FreeCAD Y
        // Reorder to match FreeCAD convention: X, Y, Z
        bbox: {
          x: parseFloat(size.x.toFixed(2)),
          y: parseFloat(size.z.toFixed(2)),
          z: parseFloat(size.y.toFixed(2)),
        },
        volume_cm3: parseFloat((Math.abs(totalVolumeMm3) / 1000).toFixed(3)),
      }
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
            color: '#7a7163',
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
            color: '#a8451c',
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
            color: '#a29a8a',
            pointerEvents: 'none',
            userSelect: 'none',
          }}
        >
          Drag to orbit · Scroll to zoom
        </div>
      )}

      {status === 'loaded' && showViewModes && (() => {
        // Schematic sub-modes — wireframe is the default when "Schematic" is clicked
        const SCHEMATIC_MODES: ViewMode[] = ['wireframe', 'outline', 'sobel', 'toon']
        const SCHEMATIC_LABELS: Record<ViewMode, string> = {
          illustrated: 'Illustrated',
          wireframe:   'Wireframe',
          shaded:      'Shaded',
          outline:     'Outline',
          sobel:       'Sobel',
          toon:        'Toon',
        }
        const isSchematic = SCHEMATIC_MODES.includes(viewMode)

        type TopMode = 'illustrated' | 'schematic' | 'shaded'
        const topButtons: { id: TopMode; label: string; active: boolean; onClick: () => void }[] = [
          {
            id: 'illustrated',
            label: 'Illustrated',
            active: viewMode === 'illustrated',
            onClick: () => setViewMode('illustrated'),
          },
          {
            id: 'schematic',
            label: 'Schematic',
            active: isSchematic,
            // Clicking Schematic defaults to wireframe; if a sub-mode is already
            // active, keep it (no-op).
            onClick: () => { if (!isSchematic) setViewMode('wireframe') },
          },
          {
            id: 'shaded',
            label: 'Shaded',
            active: viewMode === 'shaded',
            onClick: () => setViewMode('shaded'),
          },
        ]

        return (
          <div
            style={{
              position: 'absolute',
              top: 8,
              right: 8,
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
              fontSize: 10,
              userSelect: 'none',
            }}
          >
            {/* Top row: Illustrated | Schematic | Shaded */}
            <div
              style={{
                display: 'flex',
                background: 'rgba(242, 237, 227, 0.92)',
                border: '1px solid #c9c0aa',
                borderRadius: 4,
                overflow: 'hidden',
                backdropFilter: 'blur(4px)',
              }}
            >
              {topButtons.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={b.onClick}
                  title={b.label}
                  style={{
                    padding: '5px 9px',
                    background: b.active ? '#18150f' : 'transparent',
                    color: b.active ? '#f2ede3' : '#4b443a',
                    border: 'none',
                    cursor: 'pointer',
                    letterSpacing: '0.04em',
                  }}
                >
                  {b.label}
                </button>
              ))}
            </div>

            {/* Sub-row: only when Schematic is active */}
            {isSchematic && (
              <div
                style={{
                  display: 'flex',
                  background: 'rgba(216, 225, 237, 0.92)',
                  border: '1px solid #1e3a5f',
                  borderRadius: 4,
                  overflow: 'hidden',
                  backdropFilter: 'blur(4px)',
                }}
              >
                {SCHEMATIC_MODES.map((mode) => {
                  const active = viewMode === mode
                  return (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => setViewMode(mode)}
                      title={SCHEMATIC_LABELS[mode]}
                      style={{
                        padding: '5px 9px',
                        background: active ? '#1e3a5f' : 'transparent',
                        color: active ? '#f2ede3' : '#1e3a5f',
                        border: 'none',
                        cursor: 'pointer',
                        letterSpacing: '0.04em',
                      }}
                    >
                      {SCHEMATIC_LABELS[mode]}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )
      })()}
    </div>
  )
})
