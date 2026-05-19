import * as THREE from 'three'
import type { MeshEntry, OcctResult } from './types'
import type { OcctInitOptions } from './tessellator'

const PALETTE: number[] = [
  0x5b8def, 0x6fcf97, 0xf2994a, 0xbb6bd9, 0x56ccf2, 0xeb5757, 0xf2c94c,
  0x2f80ed, 0x27ae60, 0xe0e0e0, 0xff6b6b, 0x4ecdc4, 0xffe66d, 0x95e1d3,
  0xf38181,
]

/** @internal */
interface OrbitState {
  sph: { theta: number; phi: number; radius: number }
  target: THREE.Vector3
  update: () => void
}

/**
 * Lightweight Three.js viewer with manual orbit controls.
 *
 * Accepts an `HTMLCanvasElement` and a container `HTMLElement`.  The container
 * is watched by a `ResizeObserver` so the renderer always fills it.
 *
 * Call `dispose()` to clean up all GPU resources and event listeners.
 */
export class Viewer {
  readonly scene: THREE.Scene
  readonly camera: THREE.PerspectiveCamera
  readonly renderer: THREE.WebGLRenderer
  readonly modelGroup: THREE.Group
  readonly gridHelper: THREE.GridHelper

  meshEntries: MeshEntry[] = []
  colorIndex = 0

  private readonly canvas: HTMLCanvasElement
  private readonly container: HTMLElement
  private readonly orbit: OrbitState
  private wireframeMode = false
  private animFrameId = 0
  private readonly resizeObserver: ResizeObserver
  private readonly mouseupHandler: () => void

  constructor(canvas: HTMLCanvasElement, container: HTMLElement) {
    this.canvas = canvas
    this.container = container

    // Scene
    this.scene = new THREE.Scene()
    this.camera = new THREE.PerspectiveCamera(
      45,
      Math.max(container.clientWidth, 1) / Math.max(container.clientHeight, 1),
      0.1,
      100000
    )
    this.camera.position.set(50, 50, 100)

    // Renderer
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      logarithmicDepthBuffer: true,
      preserveDrawingBuffer: true, // required for canvas.toBlob() to capture non-black frames
    })
    this.renderer.setSize(container.clientWidth || 640, container.clientHeight || 400)
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    this.renderer.setClearColor(0x0a0a0c, 1)
    // outputColorSpace replaces outputEncoding as of Three.js r152
    if ('outputColorSpace' in this.renderer) {
      // r152+
      (this.renderer as unknown as { outputColorSpace: string }).outputColorSpace =
        'srgb'
    } else {
      // pre-r152 fallback
      ;(this.renderer as unknown as { outputEncoding: number }).outputEncoding = 3001 // THREE.sRGBEncoding
    }
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.2

    // Lighting
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.45))
    const d1 = new THREE.DirectionalLight(0xffffff, 0.8)
    d1.position.set(100, 200, 150)
    this.scene.add(d1)
    const d2 = new THREE.DirectionalLight(0x8888ff, 0.3)
    d2.position.set(-100, -50, -100)
    this.scene.add(d2)
    const d3 = new THREE.DirectionalLight(0xffddaa, 0.2)
    d3.position.set(-50, 100, -80)
    this.scene.add(d3)

    // Grid
    this.gridHelper = new THREE.GridHelper(200, 40, 0x222228, 0x18181c)
    this.gridHelper.visible = false
    this.scene.add(this.gridHelper)

    // Model group — rotate FreeCAD Z-up to Three.js Y-up
    this.modelGroup = new THREE.Group()
    this.modelGroup.rotation.x = -Math.PI / 2
    this.scene.add(this.modelGroup)

    // Orbit controls (manual, no external dependency)
    this.orbit = this.initOrbitControls()

    // Persist mouseup handler reference so we can remove it on dispose
    this.mouseupHandler = () => {
      this._isDragging = false
      this._isPanning = false
    }
    window.addEventListener('mouseup', this.mouseupHandler)

    // Resize observer
    this.resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth || 1
      const h = container.clientHeight || 1
      this.camera.aspect = w / h
      this.camera.updateProjectionMatrix()
      this.renderer.setSize(w, h)
    })
    this.resizeObserver.observe(container)

    // Render loop
    const animate = () => {
      this.animFrameId = requestAnimationFrame(animate)
      this.renderer.render(this.scene, this.camera)
    }
    animate()
  }

  // Shared drag state accessed by initOrbitControls and the mouseup handler
  private _isDragging = false
  private _isPanning = false

  private initOrbitControls(): OrbitState {
    let prev = { x: 0, y: 0 }
    const sph = { theta: Math.PI / 4, phi: Math.PI / 3.5, radius: 150 }
    const target = new THREE.Vector3()

    const update = () => {
      const sp = Math.sin(sph.phi)
      this.camera.position.set(
        target.x + sph.radius * sp * Math.sin(sph.theta),
        target.y + sph.radius * Math.cos(sph.phi),
        target.z + sph.radius * sp * Math.cos(sph.theta)
      )
      this.camera.lookAt(target)
    }
    update()

    this.canvas.addEventListener('mousedown', (e) => {
      if (e.button === 0) this._isDragging = true
      if (e.button === 1 || e.button === 2) this._isPanning = true
      prev = { x: e.clientX, y: e.clientY }
    })

    this.canvas.addEventListener('mousemove', (e) => {
      const dx = e.clientX - prev.x
      const dy = e.clientY - prev.y
      prev = { x: e.clientX, y: e.clientY }

      if (this._isDragging) {
        sph.theta -= dx * 0.005
        sph.phi = Math.max(0.1, Math.min(Math.PI - 0.1, sph.phi - dy * 0.005))
        update()
      }

      if (this._isPanning) {
        const s = sph.radius * 0.001
        const right = new THREE.Vector3()
          .crossVectors(
            this.camera.up,
            new THREE.Vector3().subVectors(this.camera.position, target)
          )
          .normalize()
        target.addScaledVector(right, dx * s)
        target.addScaledVector(this.camera.up, -dy * s)
        update()
      }
    })

    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault())

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault()
        sph.radius *= e.deltaY > 0 ? 1.1 : 0.9
        sph.radius = Math.max(0.5, Math.min(50000, sph.radius))
        update()
      },
      { passive: false }
    )

    return { sph, target, update }
  }

  /** Fit the camera to the current model bounds. */
  fitToView(): void {
    const box = new THREE.Box3().setFromObject(this.modelGroup)
    if (box.isEmpty()) return
    const center = box.getCenter(new THREE.Vector3())
    const size = box.getSize(new THREE.Vector3())
    const maxDim = Math.max(size.x, size.y, size.z)
    this.orbit.target.copy(center)
    this.orbit.sph.radius = maxDim * 2
    this.orbit.sph.theta = Math.PI / 4
    this.orbit.sph.phi = Math.PI / 3.5
    this.orbit.update()
    this.gridHelper.scale.setScalar(Math.max(1, maxDim / 100))
    this.gridHelper.position.y = box.min.y
  }

  /** Remove all meshes from the scene and reset state. */
  clearModel(): void {
    while (this.modelGroup.children.length) {
      const c = this.modelGroup.children[0]
      c.traverse((node) => {
        if (node instanceof THREE.Mesh) {
          node.geometry?.dispose()
          if (node.material instanceof THREE.Material) node.material.dispose()
        }
      })
      this.modelGroup.remove(c)
    }
    this.meshEntries = []
    this.colorIndex = 0
  }

  /**
   * Build Three.js meshes from an OCCT tessellation result.
   *
   * Copies emscripten heap views into fresh TypedArrays so they survive
   * beyond the WASM call frame.
   */
  buildMeshes(result: OcctResult, _colorOverride?: number): THREE.Mesh[] {
    const meshes: THREE.Mesh[] = []
    if (!result?.success) return meshes

    for (let i = 0; i < result.meshes.length; i++) {
      const md = result.meshes[i]
      const geo = new THREE.BufferGeometry()

      const posArray = new Float32Array(md.attributes.position.array)
      geo.setAttribute('position', new THREE.Float32BufferAttribute(posArray, 3))

      if (md.attributes.normal) {
        const normArray = new Float32Array(md.attributes.normal.array)
        geo.setAttribute('normal', new THREE.Float32BufferAttribute(normArray, 3))
      }

      if (md.index) {
        const idxArray = new Uint32Array(md.index.array)
        geo.setIndex(new THREE.BufferAttribute(idxArray, 1))
      }

      geo.computeBoundingBox()
      if (!md.attributes.normal) geo.computeVertexNormals()

      let color: THREE.ColorRepresentation =
        PALETTE[(this.colorIndex + i) % PALETTE.length]
      if (md.color) {
        color = new THREE.Color(md.color[0] / 255, md.color[1] / 255, md.color[2] / 255)
      }

      const mat = new THREE.MeshPhysicalMaterial({
        color,
        metalness: 0.08,
        roughness: 0.42,
        clearcoat: 0.15,
        side: THREE.FrontSide,
        wireframe: this.wireframeMode,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      })

      const mesh = new THREE.Mesh(geo, mat)
      const triCount = md.index
        ? md.index.array.length / 3
        : md.attributes.position.array.length / 9
      mesh.userData.triCount = Math.round(triCount)
      meshes.push(mesh)
    }

    this.colorIndex += result.meshes.length || 1
    return meshes
  }

  /**
   * Add a named group of meshes to the model group.
   *
   * Returns the `MeshEntry` that was pushed onto `meshEntries`.
   */
  addMeshGroup(
    objName: string,
    name: string,
    type: string,
    meshes: THREE.Mesh[],
    visible: boolean
  ): MeshEntry {
    if (meshes.length === 0) {
      const entry: MeshEntry = {
        objName,
        name,
        type,
        mesh: null,
        visible,
        tris: 0,
        colorHex: '#444',
      }
      this.meshEntries.push(entry)
      return entry
    }

    const group = new THREE.Group()
    group.name = name
    let tris = 0
    meshes.forEach((m) => {
      group.add(m)
      tris += (m.userData.triCount as number) || 0
    })
    group.visible = visible
    this.modelGroup.add(group)

    const colorHex =
      '#' +
      ((meshes[0].material as THREE.MeshPhysicalMaterial).color?.getHexString() || '444')
    const entry: MeshEntry = { objName, name, type, mesh: group, visible, tris, colorHex }
    this.meshEntries.push(entry)
    return entry
  }

  /**
   * Fetch `url`, determine its format from the extension, and render it.
   *
   * Supports `.fcstd` (FreeCAD archive), `.step`/`.stp`, `.brep`/`.brp`,
   * and `.iges`/`.igs`.
   */
  async loadUrl(url: string, occtOptions?: OcctInitOptions): Promise<void> {
    const response = await fetch(url)
    if (!response.ok) {
      throw new Error(`HTTP ${response.status}: ${response.statusText}`)
    }
    const buffer = await response.arrayBuffer()
    const data = new Uint8Array(buffer)

    // Determine file format.  Prefer the URL extension, but fall back to
    // magic-byte sniffing so that CID-based URLs (e.g. /ipfs/<hash>) without
    // an extension are handled correctly.
    //   FCStd / ZIP magic: PK\x03\x04  (bytes 0–3 = 0x50 0x4b 0x03 0x04)
    //   gzip magic:        \x1f \x8b   (bytes 0–1)
    let ext = url.split('?')[0].split('.').pop()?.toLowerCase() ?? ''
    if (ext === '' || ext.length > 10 || (!['fcstd','step','stp','brep','brp','iges','igs'].includes(ext))) {
      // Sniff from content-type first
      const ct = response.headers.get('content-type') ?? ''
      if (ct.includes('zip') || ct.includes('fcstd')) {
        ext = 'fcstd'
      } else if (
        data.length >= 4 &&
        data[0] === 0x50 && data[1] === 0x4b && data[2] === 0x03 && data[3] === 0x04
      ) {
        // ZIP magic bytes → FCStd
        ext = 'fcstd'
      } else if (data.length >= 2 && data[0] === 0x1f && data[1] === 0x8b) {
        // gzip-compressed BRep
        ext = 'brp'
      }
    }

    this.clearModel()

    // Dynamic imports keep the parser/tessellator out of eager evaluation
    // paths so that WASM loading is truly lazy.
    const { initOCCT, tessellate } = await import('./tessellator')
    const occt = await initOCCT(occtOptions)
    void occt // ensure module is ready before tessellating

    if (ext === 'fcstd') {
      const {
        extractArchive,
        parseDocumentXml,
        parseGuiDocument,
        findShapeFiles,
      } = await import('./parser')

      const files = extractArchive(data)
      const docXml = files['Document.xml']
      if (!docXml) throw new Error('FCStd archive is missing Document.xml')

      const decoder = new TextDecoder()
      const { objects } = parseDocumentXml(decoder.decode(docXml))

      const guiXml = files['GuiDocument.xml']
      if (guiXml) parseGuiDocument(decoder.decode(guiXml), objects)

      const shapeFiles = findShapeFiles(files)

      // Render objects that have a shape file and are not just geometry helpers
      for (const obj of objects) {
        if (!obj.shapeFile) continue

        const shapeData = shapeFiles[obj.shapeFile] ?? files[obj.shapeFile]
        // Skip missing or empty shape files (e.g. SuppressedShape, empty brp stubs)
        if (!shapeData || shapeData.length === 0) continue

        const result = tessellate(shapeData, obj.shapeFile)
        const meshes = this.buildMeshes(result)
        this.addMeshGroup(obj.name, obj.label, obj.type, meshes, obj.visible)
      }
    } else {
      const { tessellate: tess } = await import('./tessellator')
      const result = tess(data, `model.${ext}`)
      const meshes = this.buildMeshes(result)
      this.addMeshGroup('model', 'model', 'shape', meshes, true)
    }

    this.fitToView()
  }

  /** Toggle wireframe rendering on all meshes. Returns the new state. */
  toggleWireframe(): boolean {
    this.wireframeMode = !this.wireframeMode
    this.modelGroup.traverse((c) => {
      if (c instanceof THREE.Mesh && c.material instanceof THREE.Material) {
        ;(c.material as THREE.MeshPhysicalMaterial).wireframe = this.wireframeMode
      }
    })
    return this.wireframeMode
  }

  /** Toggle the floor grid. Returns the new visibility state. */
  toggleGrid(): boolean {
    this.gridHelper.visible = !this.gridHelper.visible
    return this.gridHelper.visible
  }

  /** Briefly highlight a mesh entry (emissive glow). */
  highlightEntry(entry: MeshEntry): void {
    // Reset all emissive
    this.modelGroup.children.forEach((child) => {
      child.traverse((c) => {
        if (c instanceof THREE.Mesh && c.material instanceof THREE.MeshPhysicalMaterial) {
          c.material.emissive.set(0x000000)
        }
      })
    })
    // Apply to the selected entry
    if (entry.mesh) {
      entry.mesh.traverse((c) => {
        if (c instanceof THREE.Mesh && c.material instanceof THREE.MeshPhysicalMaterial) {
          c.material.emissive.set(0x1a1a3a)
        }
      })
    }
  }

  /** Sum of triangles across all loaded mesh entries. */
  getTotalTris(): number {
    return this.meshEntries.reduce((sum, e) => sum + e.tris, 0)
  }

  /**
   * Dispose all GPU resources, cancel the animation loop, and remove event
   * listeners.  Must be called when the viewer is unmounted.
   */
  dispose(): void {
    cancelAnimationFrame(this.animFrameId)
    this.resizeObserver.disconnect()
    window.removeEventListener('mouseup', this.mouseupHandler)
    this.clearModel()
    this.renderer.dispose()
  }
}
