'use client'
// use client: three.js and occt-import-js require browser APIs (WebGL, Worker, WASM)

import { useEffect, useRef } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'

interface Props {
  fileUrl: string
  thumbnailUrl?: string
}

export default function ModelViewerImpl({ fileUrl, thumbnailUrl }: Props) {
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const container = containerRef.current
    if (!container) return

    // --- Scene setup ---
    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0x18181b)

    const width = container.clientWidth || 640
    const height = container.clientHeight || 360
    const camera = new THREE.PerspectiveCamera(45, width / height, 0.01, 10000)
    camera.position.set(0, 0, 5)

    const renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setPixelRatio(window.devicePixelRatio)
    renderer.setSize(width, height)
    container.appendChild(renderer.domElement)

    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true

    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 0.6)
    scene.add(ambientLight)
    const dirLight = new THREE.DirectionalLight(0xffffff, 0.8)
    dirLight.position.set(5, 10, 7.5)
    scene.add(dirLight)

    // Animation loop
    let animFrameId: number
    function animate() {
      animFrameId = requestAnimationFrame(animate)
      controls.update()
      renderer.render(scene, camera)
    }
    animate()

    // ResizeObserver
    const resizeObserver = new ResizeObserver(() => {
      if (!container) return
      const w = container.clientWidth
      const h = container.clientHeight
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    })
    resizeObserver.observe(container)

    // Load model
    let cancelled = false
    async function loadModel() {
      try {
        const response = await fetch(fileUrl)
        if (!response.ok) throw new Error(`Fetch failed: ${response.status}`)
        const buffer = await response.arrayBuffer()
        const fileBuffer = new Uint8Array(buffer)

        // Dynamically import occt-import-js to keep it out of the main bundle
        const occtimportjs = (await import('occt-import-js')).default
        const occt = await occtimportjs()
        if (cancelled) return

        // FCStd files contain a STEP or BREP inside; try STEP first, fall back to BREP
        let result: OcctResult = occt.ReadStepFile(fileBuffer, null)
        if (!result.success) {
          result = occt.ReadBrepFile(fileBuffer, null)
        }
        if (!result.success || cancelled) return

        const group = new THREE.Group()

        for (const mesh of result.meshes) {
          const positions = new Float32Array(mesh.attributes.position.array)
          const indices = new Uint32Array(mesh.index.array)

          const geometry = new THREE.BufferGeometry()
          geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))
          geometry.setIndex(new THREE.BufferAttribute(indices, 1))

          if (mesh.attributes.normal) {
            const normals = new Float32Array(mesh.attributes.normal.array)
            geometry.setAttribute('normal', new THREE.BufferAttribute(normals, 3))
          } else {
            geometry.computeVertexNormals()
          }

          const color = mesh.color
            ? new THREE.Color(mesh.color[0], mesh.color[1], mesh.color[2])
            : new THREE.Color(0x8ab4f8)

          const material = new THREE.MeshPhongMaterial({
            color,
            side: THREE.DoubleSide,
            shininess: 60,
          })

          group.add(new THREE.Mesh(geometry, material))
        }

        if (cancelled) return
        scene.add(group)

        // Fit camera to model
        const box = new THREE.Box3().setFromObject(group)
        const size = box.getSize(new THREE.Vector3())
        const center = box.getCenter(new THREE.Vector3())
        const maxDim = Math.max(size.x, size.y, size.z)

        camera.position.set(center.x, center.y, center.z + maxDim * 2)
        controls.target.copy(center)
        controls.update()
      } catch {
        // If loading fails and there is a thumbnail, show it instead
        if (!cancelled && thumbnailUrl && container) {
          container.style.backgroundImage = `url(${thumbnailUrl})`
          container.style.backgroundSize = 'contain'
          container.style.backgroundRepeat = 'no-repeat'
          container.style.backgroundPosition = 'center'
        }
      }
    }

    loadModel()

    return () => {
      cancelled = true
      cancelAnimationFrame(animFrameId)
      resizeObserver.disconnect()
      controls.dispose()
      renderer.dispose()
      if (container.contains(renderer.domElement)) {
        container.removeChild(renderer.domElement)
      }
    }
  }, [fileUrl, thumbnailUrl])

  return (
    <div
      ref={containerRef}
      className="relative w-full overflow-hidden rounded-xl bg-zinc-900"
      style={{ aspectRatio: '16/9' }}
      aria-label="3D model viewer"
    />
  )
}
