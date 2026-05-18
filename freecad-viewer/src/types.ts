import type * as THREE from 'three'

/** A single FreeCAD document object (part, body, feature, etc.) */
export interface FCObject {
  /** Internal FreeCAD name (e.g. "Body", "Pad") */
  name: string
  /** Human-readable display label */
  label: string
  /** FreeCAD type string (e.g. "PartDesign::Body", "Part::Feature") */
  type: string
  /** Path to the BRep shape file inside the archive, if any */
  shapeFile: string | null
  /** Whether the object should be rendered */
  visible: boolean
  /**
   * Packed ABGR color integer from FreeCAD.
   * Use `unpackColor()` to decode to [r, g, b] in 0–255.
   */
  color: number | null
  /** Names of child objects (for container types like Body, Part) */
  children: string[]
  /** Name of the parent container, if any */
  parent: string | null
}

/** Parsed representation of a FreeCAD document */
export interface FCDocument {
  objects: FCObject[]
  /** FreeCAD version string extracted from Document.xml */
  fcVersion: string
}

/** Entry in the viewer's mesh list — one per scene object */
export interface MeshEntry {
  /** Internal FreeCAD object name, used for tree linking */
  objName: string
  /** Display label shown in UI */
  name: string
  /** FreeCAD type string */
  type: string
  /** Three.js group in the scene, or null if the object produced no geometry */
  mesh: THREE.Group | null
  /** Whether the group is currently visible */
  visible: boolean
  /** Triangle count */
  tris: number
  /** CSS hex color of the first mesh material (e.g. "#5b8def") */
  colorHex: string
}

/** Tessellation result returned by occt-import-js */
export interface OcctResult {
  success: boolean
  meshes: OcctMesh[]
}

/** A single tessellated mesh from OCCT */
export interface OcctMesh {
  attributes: {
    position: { array: Float32Array }
    normal?: { array: Float32Array }
  }
  index?: { array: Uint32Array }
  /** Per-mesh color as [r, g, b] in 0–255 */
  color?: [number, number, number]
  name?: string
}

/** The occt-import-js WASM module interface */
export interface OcctModule {
  ReadBrepFile(data: Uint8Array, params: null): OcctResult
  ReadStepFile(data: Uint8Array, params: null): OcctResult
  ReadIgesFile(data: Uint8Array, params: null): OcctResult
}
