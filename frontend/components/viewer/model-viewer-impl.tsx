'use client'
// use client: Three.js and OCCT WASM require browser APIs (WebGL, WASM)

import { FreeCADViewer } from '@built/freecad-viewer'

interface Props {
  fileUrl: string
  thumbnailUrl?: string
}

export default function ModelViewerImpl({ fileUrl, thumbnailUrl }: Props) {
  return (
    <FreeCADViewer
      url={fileUrl}
      width="100%"
      height="100%"
      className="relative w-full overflow-hidden rounded-xl"
      background="#18181b"
      showControls
      onError={() => {
        // If the 3D viewer fails and a thumbnail is available, the parent
        // component (model-viewer.tsx) is responsible for showing it.
        // The FreeCADViewer will display its own inline error state.
        void thumbnailUrl
      }}
    />
  )
}
