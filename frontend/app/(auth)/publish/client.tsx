// use client: file upload, form state, drag-and-drop, TanStack Query mutation
"use client"

import { useCallback, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { UploadIcon } from 'lucide-react'
import dynamic from 'next/dynamic'
import { Skeleton } from '@/components/ui/skeleton'
import { usePublishModel } from '@/lib/queries/models'

// Lazy-load the publish form (pulls in react-hook-form + zod resolver, ~73 KB gz).
// It only renders after a file has been selected, so it is never part of the initial JS.
const FormModelPublish = dynamic(
  () => import('@/components/forms/models/publish').then((m) => ({ default: m.FormModelPublish })),
  {
    loading: () => <Skeleton className="h-64 w-full rounded-xl" />,
  },
)
import { ROUTES } from '@/lib/constants'
import { copy } from '@/lib/copy'
import { cn } from '@/lib/utils'

interface Props {
  token: string
  username: string
}

export function PublishClient({ token, username }: Props) {
  const router = useRouter()
  const [file, setFile] = useState<File | null>(null)
  const [dragActive, setDragActive] = useState(false)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const { mutateAsync: publishModel } = usePublishModel()

  function acceptFile(f: File) {
    setFile(f)
  }

  function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0]
    if (f) acceptFile(f)
  }

  function handleDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragActive(false)
    const f = e.dataTransfer.files?.[0]
    if (f) acceptFile(f)
  }

  function handleDragOver(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault()
    setDragActive(true)
  }

  function handleDragLeave() {
    setDragActive(false)
  }

  function handleDropZoneClick() {
    inputRef.current?.click()
  }

  async function handlePublish(data: {
    file: File
    name: string
    description?: string
    license: string
    tags?: string
  }) {
    const result = await publishModel({
      ...data,
      token,
      username,
    })

    // Extract slug from the response URL: /users/{username}/{slug}
    const responseData = result.data as Record<string, unknown> | undefined
    const url = responseData?.url as string | undefined
    let slug: string | undefined

    if (url) {
      const parts = url.split('/')
      slug = parts[parts.length - 1]
    }

    setSuccessMessage(copy.models.publishSuccess)

    if (slug) {
      // Brief pause so the user sees the success state
      await new Promise((r) => setTimeout(r, 800))
      router.push(ROUTES.modelDetail(username, slug))
    }
  }

  return (
    <div className="mx-auto w-full max-w-xl px-4 py-10 space-y-8">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{copy.models.publishTitle}</h1>
        <p className="text-sm text-muted-foreground">{copy.models.publishSubtitle}</p>
      </div>

      {successMessage && (
        <div className="rounded-lg border border-green-500/30 bg-green-500/10 px-4 py-3 text-sm text-green-600 dark:text-green-400">
          {successMessage}
        </div>
      )}

      {/* Phase A: drop zone */}
      {!file && (
        <>
          <div
            role="button"
            tabIndex={0}
            aria-label="Upload FCStd file"
            onClick={handleDropZoneClick}
            onKeyDown={(e) => e.key === 'Enter' && handleDropZoneClick()}
            onDrop={handleDrop}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            className={cn(
              'flex flex-col items-center justify-center gap-4 rounded-xl border-2 border-dashed px-6 py-16 text-center cursor-pointer transition-colors',
              dragActive
                ? 'border-primary bg-primary/5'
                : 'border-border hover:border-primary/50 hover:bg-muted/30',
            )}
          >
            <UploadIcon className="size-10 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              {dragActive ? copy.models.dropZoneActive : copy.models.dropZoneLabel}
            </p>
          </div>

          {/* Hidden file input */}
          <input
            ref={inputRef}
            type="file"
            accept=".FCStd,.fcstd"
            className="sr-only"
            onChange={handleInputChange}
            aria-hidden="true"
          />
        </>
      )}

      {/* Phase B: metadata form */}
      {file && (
        <FormModelPublish file={file} onSubmit={handlePublish} />
      )}
    </div>
  )
}
