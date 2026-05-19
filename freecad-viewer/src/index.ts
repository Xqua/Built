export { FreeCADViewer } from './FreeCADViewer'
export type { FreeCADViewerProps, FreeCADViewerHandle } from './FreeCADViewer'

export { Viewer } from './viewer'

export { initOCCT, tessellate, getOcctModule } from './tessellator'
export type { OcctInitOptions } from './tessellator'

export {
  extractArchive,
  maybeDecompress,
  parseDocumentXml,
  parseGuiDocument,
  findShapeFiles,
  unpackColor,
} from './parser'

export type {
  FCObject,
  FCDocument,
  MeshEntry,
  OcctResult,
  OcctMesh,
  OcctModule,
} from './types'
