import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import type { MeshEntry, OcctResult } from './types'
import type { OcctInitOptions } from './tessellator'

// Paper/ink palette — matches the Built design system (globals.css tokens)
const PALETTE: number[] = [
  0xddd5c2, // paper-3 (warm neutral base)
  0xd8e1ed, // steel-tint (soft blue)
  0xf0dbc9, // oxide-tint (warm rose)
  0xd5dde0, // muted slate
  0xdde5d8, // muted sage
  0xe5dde8, // muted lavender
  0xe8e3d5, // paper-2
]

const INK = 0x18150f        // --ink: 36 21% 8%
const PAPER = 0xf2ede3      // --paper: 36 33% 92%
const EDGE_COLOR = 0x1e3a5f // --steel: 213 53% 25% (blueprint blue)
const EDGE_ANGLE_DEG = 12   // crease threshold — low enough to catch tessellated curves at sharp rims without showing flat-surface triangulation

/** Available rendering modes. */
export type ViewMode =
  | 'illustrated'  // Lambert flat fills + edges (engineering drawing)
  | 'wireframe'    // edges only, no fills
  | 'shaded'       // smooth Lambert, no edges
  | 'outline'      // smooth + OutlinePass silhouette + edges  (experimental)
  | 'sobel'        // smooth + Sobel-on-normals contours + edges (experimental)
  | 'toon'         // MeshToonMaterial + inverted-hull outline + edges (experimental)

// 3-step gradient map for MeshToonMaterial (cel shading)
const TOON_GRADIENT_STEPS = new Uint8Array([0x80, 0xc0, 0xff])

// Depth-based outline shader — detects silhouettes only (depth discontinuities
// against background or between objects). Uses `mix(scene, edgeColor, mask)` to
// REPLACE pixels, so the steel-blue color renders faithfully on paper.
const DepthOutlineShader = {
  uniforms: {
    tDiffuse:    { value: null as THREE.Texture | null },
    tDepth:      { value: null as THREE.Texture | null },
    cameraNear:  { value: 0.1 },
    cameraFar:   { value: 100000 },
    resolution:  { value: new THREE.Vector2(1, 1) },
    edgeColor:   { value: new THREE.Color(EDGE_COLOR) },
    // Eye-space depth gradient threshold. Tune per scene; ~5 works for cm-scale CAD.
    threshold:   { value: 1.5 },
    thickness:   { value: 1.5 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tDepth;
    uniform float cameraNear;
    uniform float cameraFar;
    uniform vec2 resolution;
    uniform vec3 edgeColor;
    uniform float threshold;
    uniform float thickness;
    varying vec2 vUv;

    // Convert non-linear depth-buffer value (0..1) to linear eye-space depth.
    float linearizeDepth(float z) {
      return (cameraNear * cameraFar) / (cameraFar - z * (cameraFar - cameraNear));
    }

    float D(vec2 p) {
      return linearizeDepth(texture2D(tDepth, p).r);
    }

    void main() {
      vec2 t = thickness / resolution;
      float c  = D(vUv);
      float l  = D(vUv + t * vec2(-1.0,  0.0));
      float r  = D(vUv + t * vec2( 1.0,  0.0));
      float u  = D(vUv + t * vec2( 0.0,  1.0));
      float d  = D(vUv + t * vec2( 0.0, -1.0));

      // Sum of absolute depth differences in the 4-neighborhood — robust silhouette detector.
      float diff = abs(l - c) + abs(r - c) + abs(u - c) + abs(d - c);

      float mask = smoothstep(threshold * 0.5, threshold, diff);

      vec4 scene = texture2D(tDiffuse, vUv);
      gl_FragColor = vec4(mix(scene.rgb, edgeColor, mask), 1.0);
    }
  `,
}

// Sobel-on-normals fragment shader — detects normal discontinuities
// (silhouettes against background + crease lines on smooth surfaces).
const SobelNormalShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tNormal:  { value: null as THREE.Texture | null },
    resolution: { value: new THREE.Vector2(1, 1) },
    edgeColor: { value: new THREE.Color(EDGE_COLOR) },
    threshold: { value: 0.35 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform sampler2D tNormal;
    uniform vec2 resolution;
    uniform vec3 edgeColor;
    uniform float threshold;
    varying vec2 vUv;

    vec3 N(vec2 p) { return texture2D(tNormal, p).rgb; }

    void main() {
      vec2 t = 1.0 / resolution;
      // 3×3 Sobel on the normal buffer
      vec3 n00 = N(vUv + t * vec2(-1.0, -1.0));
      vec3 n10 = N(vUv + t * vec2( 0.0, -1.0));
      vec3 n20 = N(vUv + t * vec2( 1.0, -1.0));
      vec3 n01 = N(vUv + t * vec2(-1.0,  0.0));
      vec3 n21 = N(vUv + t * vec2( 1.0,  0.0));
      vec3 n02 = N(vUv + t * vec2(-1.0,  1.0));
      vec3 n12 = N(vUv + t * vec2( 0.0,  1.0));
      vec3 n22 = N(vUv + t * vec2( 1.0,  1.0));
      vec3 gx = -n00 - 2.0 * n01 - n02 + n20 + 2.0 * n21 + n22;
      vec3 gy = -n00 - 2.0 * n10 - n20 + n02 + 2.0 * n12 + n22;
      float edge = length(gx) + length(gy);
      float mask = smoothstep(threshold * 0.5, threshold, edge);
      vec4 scene = texture2D(tDiffuse, vUv);
      gl_FragColor = vec4(mix(scene.rgb, edgeColor, mask), 1.0);
    }
  `,
}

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
  private viewMode: ViewMode = 'illustrated'
  private ambientLight!: THREE.AmbientLight
  private keyLight!: THREE.DirectionalLight
  private animFrameId = 0

  // Post-processing
  private composer!: EffectComposer
  private outlinePass!: ShaderPass        // custom depth-based outline (silhouette only)
  private sobelPass!: ShaderPass          // sobel-on-normals (silhouette + creases)
  private outputPass!: OutputPass
  // Outline needs a depth-texture-backed RT.
  private depthRT!: THREE.WebGLRenderTarget
  // Sobel needs a separate "scene's normals" render target.
  private normalRT!: THREE.WebGLRenderTarget
  private normalOverrideMat!: THREE.MeshNormalMaterial
  // Cached toon gradient (shared across toon materials)
  private toonGradient!: THREE.DataTexture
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
    this.renderer.setClearColor(PAPER, 1)
    // outputColorSpace replaces outputEncoding as of Three.js r152
    if ('outputColorSpace' in this.renderer) {
      // r152+
      (this.renderer as unknown as { outputColorSpace: string }).outputColorSpace =
        'srgb'
    } else {
      // pre-r152 fallback
      ;(this.renderer as unknown as { outputEncoding: number }).outputEncoding = 3001 // THREE.sRGBEncoding
    }
    // NoToneMapping keeps paper/ink values accurate — no filmic compression
    this.renderer.toneMapping = THREE.NoToneMapping
    this.renderer.toneMappingExposure = 1.0

    // Make scene.background paper-coloured explicitly so direct render and
    // composer render produce IDENTICAL backgrounds (composer's RenderPass
    // paints scene.background after clearing, so any clearColor variance
    // between render paths becomes invisible).
    this.scene.background = new THREE.Color(PAPER)

    // Lighting: dominant warm ambient for a flat illustration look by default.
    // Intensities get re-balanced per view mode (see setViewMode).
    this.ambientLight = new THREE.AmbientLight(0xfff8f0, 1.1)
    this.scene.add(this.ambientLight)
    this.keyLight = new THREE.DirectionalLight(0xfff0e8, 0.45)
    this.keyLight.position.set(100, 200, 150)
    this.scene.add(this.keyLight)
    const fill = new THREE.DirectionalLight(0xffffff, 0.1)
    fill.position.set(-100, -50, -100)
    this.scene.add(fill)

    // Grid — rule/paper-3 tones so it reads on the paper background
    this.gridHelper = new THREE.GridHelper(200, 40, 0xc9c0aa, 0xddd5c2)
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

    // ── Post-processing setup (composer always exists; passes are toggled per mode) ──
    const initW = Math.max(container.clientWidth, 1)
    const initH = Math.max(container.clientHeight, 1)
    // 8× MSAA render target so composer-rendered 1px lines look as crisp as
    // the renderer's native MSAA-on-default-framebuffer (which a 4×-MSAA
    // composer target visibly under-samples in comparison).
    const msaaTarget = new THREE.WebGLRenderTarget(initW, initH, { samples: 8 })
    this.composer = new EffectComposer(this.renderer, msaaTarget)
    this.composer.setSize(initW, initH)
    this.composer.addPass(new RenderPass(this.scene, this.camera))

    // Custom depth-based outline pass (replaces the built-in OutlinePass, which
    // doesn't blend cleanly on paper-coloured backgrounds).
    this.outlinePass = new ShaderPass(DepthOutlineShader)
    this.outlinePass.uniforms.cameraNear.value = this.camera.near
    this.outlinePass.uniforms.cameraFar.value = this.camera.far
    this.outlinePass.uniforms.resolution.value = new THREE.Vector2(initW, initH)
    this.outlinePass.enabled = false
    this.composer.addPass(this.outlinePass)

    this.sobelPass = new ShaderPass(SobelNormalShader)
    this.sobelPass.uniforms.resolution.value = new THREE.Vector2(initW, initH)
    this.sobelPass.enabled = false
    this.composer.addPass(this.sobelPass)

    this.outputPass = new OutputPass()
    this.composer.addPass(this.outputPass)

    // Normal buffer for sobel — overrides scene materials each frame in sobel mode
    this.normalRT = new THREE.WebGLRenderTarget(initW, initH, {
      type: THREE.HalfFloatType,
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
    })
    this.normalOverrideMat = new THREE.MeshNormalMaterial({ side: THREE.DoubleSide })

    // Depth-texture-backed RT for the custom outline shader (silhouette detection).
    this.depthRT = new THREE.WebGLRenderTarget(initW, initH, {
      minFilter: THREE.NearestFilter,
      magFilter: THREE.NearestFilter,
      depthBuffer: true,
      depthTexture: new THREE.DepthTexture(initW, initH),
    })

    // Toon gradient texture
    this.toonGradient = new THREE.DataTexture(
      TOON_GRADIENT_STEPS,
      TOON_GRADIENT_STEPS.length, 1,
      THREE.RedFormat,
    )
    this.toonGradient.minFilter = THREE.NearestFilter
    this.toonGradient.magFilter = THREE.NearestFilter
    this.toonGradient.needsUpdate = true

    // Resize observer
    this.resizeObserver = new ResizeObserver(() => {
      const w = container.clientWidth || 1
      const h = container.clientHeight || 1
      this.camera.aspect = w / h
      this.camera.updateProjectionMatrix()
      this.renderer.setSize(w, h)
      this.composer.setSize(w, h)
      this.normalRT.setSize(w, h)
      this.depthRT.setSize(w, h)
      this.sobelPass.uniforms.resolution.value.set(w, h)
      this.outlinePass.uniforms.resolution.value.set(w, h)
    })
    this.resizeObserver.observe(container)

    // Render loop
    const animate = () => {
      this.animFrameId = requestAnimationFrame(animate)
      this.renderFrame()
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
        if (node instanceof THREE.Mesh || node instanceof THREE.LineSegments) {
          node.geometry?.dispose()
          if (node.material instanceof THREE.Material) node.material.dispose()
          // Also dispose the alternate cached materials (lambert/toon)
          const ld = (node.userData?.lambertMat) as THREE.Material | undefined
          const td = (node.userData?.toonMat) as THREE.Material | undefined
          if (ld && ld !== node.material) ld.dispose()
          if (td && td !== node.material) td.dispose()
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

      // Use paper-palette fills regardless of FCStd color — engineering drawing
      // aesthetic requires neutral warm tones, not the original FreeCAD colors.
      const color: THREE.ColorRepresentation =
        PALETTE[(this.colorIndex + i) % PALETTE.length]

      // Flat matte fill: polygon offset pushes faces back so edge lines sit on top
      const lambertMat = new THREE.MeshLambertMaterial({
        color,
        side: THREE.FrontSide,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      })
      if (this.wireframeMode) lambertMat.visible = false

      // Toon material variant — same color, but cel-shaded via the gradient texture.
      const toonMat = new THREE.MeshToonMaterial({
        color,
        gradientMap: this.toonGradient,
        side: THREE.FrontSide,
        polygonOffset: true,
        polygonOffsetFactor: 1,
        polygonOffsetUnits: 1,
      })

      const mesh = new THREE.Mesh(geo, lambertMat)
      mesh.userData.lambertMat = lambertMat
      mesh.userData.toonMat = toonMat

      // Engineering drawing edges — sharp creases above EDGE_ANGLE_DEG only
      const edgeGeo = new THREE.EdgesGeometry(geo, EDGE_ANGLE_DEG)
      // depthWrite:false so the depth-based outline shader (outline mode) doesn't
      // see the 1px line as a depth discontinuity and paint dashed segments over it.
      const edgeMat = new THREE.LineBasicMaterial({ color: EDGE_COLOR, depthWrite: false })
      const edges = new THREE.LineSegments(edgeGeo, edgeMat)
      edges.userData.isEdge = true
      mesh.add(edges)

      // Inverted-hull outline — only visible in toon mode. Uniform 3% scale-up,
      // BackSide-only basic material in steel blue, becomes a thick silhouette.
      const hullMat = new THREE.MeshBasicMaterial({
        color: EDGE_COLOR,
        side: THREE.BackSide,
      })
      const hull = new THREE.Mesh(geo, hullMat)
      hull.scale.setScalar(1.03)
      hull.userData.isHull = true
      hull.visible = false
      mesh.add(hull)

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
      ((meshes[0].material as THREE.MeshLambertMaterial).color?.getHexString() || '444')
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

  /** Get the current view mode. */
  getViewMode(): ViewMode {
    return this.viewMode
  }

  /**
   * Switch between rendering modes. See ViewMode for full list.
   */
  setViewMode(mode: ViewMode): void {
    this.viewMode = mode
    this.wireframeMode = mode === 'wireframe'

    // Lighting — only "shaded" needs proper directional lighting since the
    // experimental modes hide faces visually anyway.
    this.ambientLight.intensity = mode === 'shaded' ? 0.5 : 1.1
    this.keyLight.intensity = mode === 'shaded' ? 0.95 : 0.45

    // Visibility rules per mode:
    //   wireframe → no faces (no depth either) + edges
    //   illustrated / shaded → opaque faces + (edges only in illustrated)
    //   outline / sobel / toon → faces invisible BUT still write depth, so the
    //     post-process passes / inverted hull can detect the silhouette + edges
    const facesOpaque = mode === 'illustrated' || mode === 'shaded'
    const facesDepthOnly = mode === 'outline' || mode === 'sobel' || mode === 'toon'
    const facesHidden = mode === 'wireframe'

    const showEdges = mode !== 'shaded'
    const showHull = mode === 'toon'
    const flatShading = mode === 'illustrated'

    // Post-process passes
    this.outlinePass.enabled = mode === 'outline'
    this.sobelPass.enabled = mode === 'sobel'

    this.modelGroup.traverse((c) => {
      if (c.userData?.isEdge) {
        c.visible = showEdges
        return
      }
      if (c.userData?.isHull) {
        c.visible = showHull
        return
      }
      if (c instanceof THREE.Mesh && c.userData?.lambertMat) {
        // Always use Lambert as the face material — toon mode now relies on
        // the inverted-hull silhouette, not toon shading on the face.
        const target = c.userData.lambertMat as THREE.MeshLambertMaterial
        target.visible = !facesHidden  // hide entirely only in wireframe
        target.colorWrite = facesOpaque  // false in outline/sobel/toon → depth-only
        target.flatShading = flatShading
        target.needsUpdate = true
        c.material = target
        void facesDepthOnly  // referenced for readability above
      }
    })
  }

  /**
   * Render one frame using the appropriate pipeline for the current view mode.
   * - sobel: pre-render the scene with normal override to normalRT, then composer.
   * - outline: pre-render the scene to depthRT (captures depth texture), then composer.
   * - everything else: direct renderer.
   *
   * IMPORTANT: we mutate `renderer.setClearColor` (not `scene.background`) so the
   * regular paper background isn't disturbed between passes.
   */
  private renderFrame(): void {
    if (this.viewMode === 'sobel') {
      const oldOverride = this.scene.overrideMaterial
      const oldBg = this.scene.background
      this.scene.overrideMaterial = this.normalOverrideMat
      this.scene.background = new THREE.Color(0x808080)
      this.renderer.setRenderTarget(this.normalRT)
      this.renderer.render(this.scene, this.camera)
      this.renderer.setRenderTarget(null)
      this.scene.overrideMaterial = oldOverride
      this.scene.background = oldBg
      this.sobelPass.uniforms.tNormal.value = this.normalRT.texture
      this.composer.render()
      return
    }
    if (this.viewMode === 'outline') {
      this.renderer.setRenderTarget(this.depthRT)
      this.renderer.clear()
      this.renderer.render(this.scene, this.camera)
      this.renderer.setRenderTarget(null)
      this.outlinePass.uniforms.tDepth.value = this.depthRT.depthTexture
      this.outlinePass.uniforms.cameraNear.value = this.camera.near
      this.outlinePass.uniforms.cameraFar.value = this.camera.far
      this.composer.render()
      return
    }
    this.renderer.render(this.scene, this.camera)
  }

  /** @deprecated Use setViewMode('wireframe' | 'illustrated') instead. */
  toggleWireframe(): boolean {
    this.setViewMode(this.viewMode === 'wireframe' ? 'illustrated' : 'wireframe')
    return this.viewMode === 'wireframe'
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
        if (c instanceof THREE.Mesh && c.material instanceof THREE.MeshLambertMaterial) {
          c.material.emissive.set(0x000000)
        }
      })
    })
    // Apply warm highlight tint to the selected entry
    if (entry.mesh) {
      entry.mesh.traverse((c) => {
        if (c instanceof THREE.Mesh && c.material instanceof THREE.MeshLambertMaterial) {
          c.material.emissive.set(0x2a1a0a)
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
    this.composer.dispose()
    this.normalRT.dispose()
    this.depthRT.dispose()
    this.normalOverrideMat.dispose()
    this.toonGradient.dispose()
    this.renderer.dispose()
  }
}
