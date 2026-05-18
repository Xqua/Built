// Type declarations for occt-import-js (no official @types package exists)

interface OcctBrepFace {
  first: number
  last: number
  color: [number, number, number] | null
}

interface OcctMesh {
  name: string
  color?: [number, number, number]
  brep_faces: OcctBrepFace[]
  attributes: {
    position: { array: number[] }
    normal?: { array: number[] }
  }
  index: { array: number[] }
}

interface OcctNode {
  name: string
  meshes: number[]
  children: OcctNode[]
}

interface OcctResult {
  success: boolean
  root: OcctNode
  meshes: OcctMesh[]
}

interface OcctParams {
  linearUnit?: 'millimeter' | 'centimeter' | 'meter' | 'inch' | 'foot'
  linearDeflectionType?: 'bounding_box_ratio' | 'absolute_value'
  linearDeflection?: number
  angularDeflection?: number
}

interface OcctInstance {
  ReadBrepFile(content: Uint8Array, params: OcctParams | null): OcctResult
  ReadStepFile(content: Uint8Array, params: OcctParams | null): OcctResult
  ReadIgesFile(content: Uint8Array, params: OcctParams | null): OcctResult
}

declare module 'occt-import-js' {
  function occtimportjs(): Promise<OcctInstance>
  export default occtimportjs
}
