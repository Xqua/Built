import { unzipSync } from 'fflate'
import { inflate } from 'pako'
import type { FCObject, FCDocument } from './types'

/**
 * Decode a FreeCAD packed ABGR color integer to [r, g, b] in 0–255.
 *
 * FreeCAD stores colors as a uint32 in ABGR byte order:
 *   bits 31–24 = alpha, bits 23–16 = blue, bits 15–8 = green, bits 7–0 = red
 * Wait — actually FreeCAD packs as: byte0=R, byte1=G, byte2=B, byte3=A
 * which means the 32-bit big-endian value is 0xRRGGBBAA.
 * When read as a little-endian uint32 it becomes 0xAABBGGRR.
 * The top byte (>>24) is therefore R.
 */
export function unpackColor(packed: number): [number, number, number] {
  const r = (packed >>> 24) & 0xff
  const g = (packed >>> 16) & 0xff
  const b = (packed >>> 8) & 0xff
  return [r, g, b]
}

/**
 * Extract all files from an FCStd ZIP archive.
 *
 * FCStd files are standard ZIP archives written by Python's zipfile module,
 * which may use STORE entries with data descriptors (bit 3 set). fflate
 * handles this correctly; JSZip does not.
 */
export function extractArchive(data: Uint8Array): Record<string, Uint8Array> {
  return unzipSync(data)
}

/**
 * Decompress a buffer if it is gzip-compressed.
 *
 * FreeCAD often gzip-compresses .brp files individually before placing them
 * in the ZIP archive. Magic bytes: 0x1f 0x8b
 */
export function maybeDecompress(data: Uint8Array): Uint8Array {
  if (data.length >= 2 && data[0] === 0x1f && data[1] === 0x8b) {
    return inflate(data)
  }
  return data
}

/**
 * Parse Document.xml from an FCStd archive.
 *
 * Extracts the object tree: name, label, type, shape file reference,
 * visibility, and color. Also builds parent–child hierarchy for container
 * types (Body, Part, Compound, etc.).
 */
export function parseDocumentXml(xmlString: string): FCDocument {
  const parser = new DOMParser()
  const doc = parser.parseFromString(xmlString, 'text/xml')
  const objects: FCObject[] = []

  // Build type map from Objects list
  const typeMap: Record<string, string> = {}
  doc.querySelectorAll('Objects > Object').forEach((o) => {
    const name = o.getAttribute('name')
    const type = o.getAttribute('type')
    if (name) typeMap[name] = type || ''
  })

  // Parse ObjectData for properties
  doc.querySelectorAll('ObjectData > Object').forEach((objNode) => {
    const name = objNode.getAttribute('name') || 'Unknown'
    const obj: FCObject = {
      name,
      label: name,
      type: typeMap[name] || '',
      shapeFile: null,
      visible: true,
      color: null,
      children: [],
      parent: null,
    }

    objNode.querySelectorAll('Property').forEach((prop) => {
      const propName = prop.getAttribute('name')
      const propType = prop.getAttribute('type')

      // Shape file reference.
      //
      // FreeCAD objects (e.g. PartDesign::Pad) can have several
      // Part::PropertyPartShape properties: "Shape" (the final solid),
      // "AddSubShape" (the intermediate feature solid) and
      // "SuppressedShape" (an empty placeholder).  We must pick the right
      // one — prefer "Shape", then "AddSubShape", never overwrite a better
      // candidate with a worse one.
      if (
        propType === 'Part::PropertyPartShape' ||
        propType === 'Part::PropertyShapeHistory'
      ) {
        const partEl = prop.querySelector('Part')
        if (partEl) {
          const file = partEl.getAttribute('file')
          if (file) {
            const priority = (f: string | null) => {
              if (!f) return -1
              const n = f.toLowerCase()
              if (n.includes('suppressed')) return 0
              if (n.includes('addsub') || n.includes('add_sub')) return 1
              // Plain ".Shape.brp" or anything else → highest priority
              return 2
            }
            if (priority(file) > priority(obj.shapeFile)) {
              obj.shapeFile = file
            }
          }
        }
      }

      // Label
      if (propName === 'Label') {
        const strEl = prop.querySelector('String')
        if (strEl) obj.label = strEl.getAttribute('value') || name
      }

      // Visibility (GuiDocument.xml may override this later)
      if (propName === 'Visibility') {
        const boolEl = prop.querySelector('Bool')
        if (boolEl) obj.visible = boolEl.getAttribute('value') === 'true'
      }

      // Color — stored as packed ABGR uint32
      if (propName === 'ShapeColor' || propName === 'DiffuseColor') {
        const uintEl = prop.querySelector('Uint')
        if (uintEl) obj.color = parseInt(uintEl.getAttribute('value') || '0')
      }
    })

    objects.push(obj)
  })

  // Build parent-child hierarchy from ObjectDeps.
  // Container types list their dependents (children) in ObjectDeps.
  const CONTAINER_TYPES = new Set([
    'PartDesign::Body',
    'App::Part',
    'Part::Compound',
    'Part::MultiFuse',
    'Part::MultiCommon',
    'Part::Boolean',
    'App::Origin',
  ])
  const objMap = new Map(objects.map((o) => [o.name, o]))

  doc.querySelectorAll('Objects > ObjectDeps').forEach((depsNode) => {
    const parentName = depsNode.getAttribute('Name') || ''
    const parentObj = objMap.get(parentName)
    if (!parentObj) return
    if (!CONTAINER_TYPES.has(parentObj.type)) return

    const seen = new Set<string>()
    depsNode.querySelectorAll('Dep').forEach((dep) => {
      const childName = dep.getAttribute('Name') || ''
      if (!childName || seen.has(childName)) return
      seen.add(childName)

      const childObj = objMap.get(childName)
      if (!childObj) return
      if (childObj.parent) return // first container wins

      // Skip Origin axes/planes (visual clutter, no geometry)
      if (
        childObj.type === 'App::Line' ||
        childObj.type === 'App::Plane' ||
        childObj.type === 'App::Origin'
      )
        return

      childObj.parent = parentName
      parentObj.children.push(childName)
    })
  })

  // FreeCAD version string
  let fcVersion = ''
  const progVer = doc.querySelector('Properties > Property[name="ProgramVersion"]')
  if (progVer) {
    const s = progVer.querySelector('String')
    if (s) fcVersion = s.getAttribute('value') || ''
  }

  return { objects, fcVersion }
}

/**
 * Parse GuiDocument.xml for per-object visibility and color overrides.
 *
 * Mutates the `objects` array in place. Call after parseDocumentXml so that
 * GUI values (which take precedence) are applied last.
 */
export function parseGuiDocument(xmlString: string, objects: FCObject[]): void {
  const parser = new DOMParser()
  const guiDoc = parser.parseFromString(xmlString, 'text/xml')

  guiDoc.querySelectorAll('ViewProvider').forEach((vp) => {
    const vpName = vp.getAttribute('name')
    const obj = objects.find((o) => o.name === vpName)
    if (!obj) return

    vp.querySelectorAll('Property').forEach((prop) => {
      const pName = prop.getAttribute('name')

      if (pName === 'Visibility') {
        const boolEl = prop.querySelector('Bool')
        if (boolEl) obj.visible = boolEl.getAttribute('value') === 'true'
      }

      if (pName === 'ShapeColor' || pName === 'ShapeMaterial') {
        const colEl = prop.querySelector('PropertyColor')
        if (colEl) {
          const val = parseInt(colEl.getAttribute('value') || '')
          if (!isNaN(val)) obj.color = val
        }
      }
    })
  })
}

/**
 * Find all BRep shape files in the extracted archive.
 *
 * Returns a map of archive path → file bytes for every file with a
 * .brp or .brep extension.
 */
export function findShapeFiles(
  files: Record<string, Uint8Array>
): Record<string, Uint8Array> {
  const shapes: Record<string, Uint8Array> = {}
  for (const [path, data] of Object.entries(files)) {
    const lower = path.toLowerCase()
    if (lower.endsWith('.brp') || lower.endsWith('.brep')) {
      shapes[path] = data
    }
  }
  return shapes
}
