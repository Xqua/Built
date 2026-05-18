import type { OcctModule, OcctResult } from './types'
import { maybeDecompress } from './parser'

/** Options for initialising the OCCT WASM module. */
export interface OcctInitOptions {
  /**
   * URL of the `occt-import-js.js` UMD script.
   * Defaults to the jsDelivr CDN for occt-import-js@0.0.23.
   */
  jsUrl?: string
  /**
   * URL of the `occt-import-js.wasm` binary.
   * When omitted the loader derives the path from `jsUrl` (i.e. it expects
   * the .wasm file to live adjacent to the .js file).
   */
  wasmUrl?: string
}

const CDN_JS =
  'https://cdn.jsdelivr.net/npm/occt-import-js@0.0.23/dist/occt-import-js.js'

// Declare the global factory that the UMD script installs on `window`.
declare function occtimportjs(options: {
  locateFile: (name: string) => string
}): Promise<OcctModule>

let occtModule: OcctModule | null = null
// Track in-flight init so concurrent callers share one promise.
let initPromise: Promise<OcctModule> | null = null

/**
 * Load a script into the document head and resolve when it has executed.
 * No-ops if the script is already present (same `src`).
 */
function loadScript(src: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (document.querySelector(`script[src="${src}"]`)) {
      resolve()
      return
    }
    const script = document.createElement('script')
    script.src = src
    script.onload = () => resolve()
    script.onerror = () => reject(new Error(`Failed to load script: ${src}`))
    document.head.appendChild(script)
  })
}

/**
 * Initialise the OpenCASCADE WASM module.
 *
 * Safe to call multiple times — the module is only loaded once.  Concurrent
 * calls before the first load completes will share a single in-flight promise.
 *
 * The WASM binary is ~7 MB and is loaded lazily from the CDN (or from the
 * URLs you supply). It is never bundled into the package.
 *
 * @example
 * // Use CDN defaults:
 * const occt = await initOCCT()
 *
 * @example
 * // Self-host the WASM (e.g. copy files from node_modules/occt-import-js/dist
 * // to your public/ directory):
 * const occt = await initOCCT({
 *   jsUrl: '/vendor/occt-import-js.js',
 *   wasmUrl: '/vendor/occt-import-js.wasm',
 * })
 */
export async function initOCCT(options: OcctInitOptions = {}): Promise<OcctModule> {
  if (occtModule) return occtModule
  if (initPromise) return initPromise

  initPromise = (async () => {
    const jsUrl = options.jsUrl ?? CDN_JS

    // The UMD script installs `window.occtimportjs`; skip injection if it's
    // already present (e.g. the caller loaded it themselves).
    if (typeof (window as unknown as Record<string, unknown>).occtimportjs === 'undefined') {
      await loadScript(jsUrl)
    }

    const factory = (window as unknown as { occtimportjs: typeof occtimportjs })
      .occtimportjs

    // Derive the WASM URL: either explicit, or adjacent to the JS file.
    const wasmUrl =
      options.wasmUrl ?? jsUrl.replace(/occt-import-js\.js$/, 'occt-import-js.wasm')

    occtModule = await factory({
      locateFile: (name: string) => {
        if (name.endsWith('.wasm')) return wasmUrl
        return name
      },
    })

    return occtModule
  })()

  return initPromise
}

/**
 * Tessellate a BRep, STEP, or IGES buffer into mesh data.
 *
 * Automatically decompresses gzip-wrapped BRep files (FreeCAD gzips .brp
 * files before placing them in the FCStd ZIP archive).
 *
 * @throws {Error} if `initOCCT()` has not been called yet.
 */
export function tessellate(rawData: Uint8Array, fileName: string): OcctResult {
  if (!occtModule) throw new Error('OCCT not initialised — call initOCCT() first')

  const data = maybeDecompress(rawData)
  const ext = fileName.toLowerCase()

  try {
    if (ext.endsWith('.step') || ext.endsWith('.stp')) {
      return occtModule.ReadStepFile(data, null)
    } else if (ext.endsWith('.iges') || ext.endsWith('.igs')) {
      return occtModule.ReadIgesFile(data, null)
    } else {
      return occtModule.ReadBrepFile(data, null)
    }
  } catch {
    return { success: false, meshes: [] }
  }
}

/** Return the cached OCCT module, or null if not yet initialised. */
export function getOcctModule(): OcctModule | null {
  return occtModule
}
