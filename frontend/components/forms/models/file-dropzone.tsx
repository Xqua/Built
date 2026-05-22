// use client: drag-and-drop + file input ref are browser-only
"use client"

import { useRef, useState } from 'react'
import { UploadIcon } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { copy } from '@/lib/copy'
import { cn } from '@/lib/utils'

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} kB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

interface FileDropzoneProps {
  file: File | null
  onAccept: (file: File) => void
  /** Comma-separated accept attribute, e.g. ".FCStd,.fcstd" */
  accept?: string
  /** Override the idle dropzone label. Defaults to `copy.models.dropZoneLabel`. */
  dropLabel?: string
  /** Override the active drag label. Defaults to `copy.models.dropZoneActive`. */
  dragActiveLabel?: string
  /** Override the replace-file button label. Defaults to `copy.publish.replaceFile`. */
  replaceLabel?: string
  className?: string
}

/**
 * Hybrid file picker: shows a large aspect-video dropzone when no file is
 * selected, swaps to a compact file card with a Replace button once a file is
 * present. Used by Publish and Remix. Drag-and-drop + click-to-pick are both
 * supported. The hidden input is mounted unconditionally so the Replace button
 * keeps working after the dropzone has been swapped out.
 */
export function FileDropzone({
  file, onAccept, accept = '.FCStd,.fcstd',
  dropLabel, dragActiveLabel, replaceLabel, className,
}: FileDropzoneProps) {
  const [dragActive, setDragActive] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const format = file?.name.split('.').pop()?.toUpperCase() ?? 'FCSTD'

  function pickFile() { inputRef.current?.click() }

  function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (f) onAccept(f)
  }
  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragActive(false)
    const f = e.dataTransfer.files?.[0]
    if (f) onAccept(f)
  }
  function handleDragOver(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragActive(true)
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="sr-only"
        onChange={handleInputChange}
        aria-hidden="true"
      />

      {!file ? (
        <div className={cn('border border-rule rounded overflow-hidden aspect-video bg-paper-2 relative', className)}>
          <div
            role="button"
            tabIndex={0}
            aria-label={dropLabel ?? copy.models.dropZoneLabel}
            onClick={pickFile}
            onKeyDown={(e) => e.key === 'Enter' && pickFile()}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={() => setDragActive(false)}
            className={cn(
              'absolute inset-0 flex flex-col items-center justify-center gap-4 text-center cursor-pointer transition-colors',
              dragActive ? 'bg-paper border-2 border-dashed border-ink' : 'hover:bg-paper/50',
            )}
          >
            <UploadIcon className="size-10 text-ink-3" />
            <p className="text-sm text-ink-3">
              {dragActive ? (dragActiveLabel ?? copy.models.dropZoneActive) : (dropLabel ?? copy.models.dropZoneLabel)}
            </p>
          </div>
        </div>
      ) : (
        <div className={cn('border border-rule rounded bg-paper-2 p-4', className)}>
          <div className="flex items-center gap-4">
            <div className="shrink-0 w-11 h-13 border border-rule rounded bg-paper flex flex-col items-center justify-end pb-1 gap-0.5">
              <svg viewBox="0 0 20 24" className="w-6 h-6 text-ink-3" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="M3 2h9l4 4v16a1 1 0 01-1 1H3a1 1 0 01-1-1V3a1 1 0 011-1z" />
                <path d="M12 2v4h4" />
              </svg>
              <span className="font-mono text-[7px] text-ink-3 uppercase tracking-wide">{format}</span>
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-mono text-sm text-ink truncate">{file.name}</p>
              <p className="text-xs text-ink-3 mt-0.5">{formatFileSize(file.size)}</p>
            </div>
            <div className="shrink-0 flex items-center gap-2">
              <Badge variant="secondary">{format}</Badge>
              <button
                type="button"
                onClick={pickFile}
                className="text-xs font-mono border border-rule rounded px-3 py-1.5 text-ink-2 hover:border-ink-2 transition-colors"
              >
                {replaceLabel ?? copy.publish.replaceFile}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
