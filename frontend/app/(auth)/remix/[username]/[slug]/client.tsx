// use client: file upload state, drag-and-drop, form interaction, useMutation
"use client"

import { useCallback, useRef, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { UploadIcon, XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { useRemixModel } from '@/lib/queries/models'
import { copy } from '@/lib/copy'
import { ROUTES, SPDX_COMMON } from '@/lib/constants'
import { cn } from '@/lib/utils'

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------
const schema = z.object({
  name: z.string().min(1, 'Name is required').max(200),
  description: z.string().max(5000).optional(),
  license: z.string().min(1, 'License is required'),
})

type FormData = z.infer<typeof schema>

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------
interface Props {
  parentUsername: string
  parentSlug: string
  parentName: string
  parentLicense: string
  token: string
  builderUsername: string
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export function RemixClient({
  parentUsername,
  parentSlug,
  parentName,
  parentLicense,
  token,
  builderUsername,
}: Props) {
  const router = useRouter()
  const [file, setFile] = useState<File | null>(null)
  const [dragActive, setDragActive] = useState(false)
  const [successMessage, setSuccessMessage] = useState<string | null>(null)
  const inputRef = useRef<HTMLInputElement>(null)

  const { mutateAsync: remixModel } = useRemixModel()

  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: copy.models.remixNamePlaceholder(parentName),
      description: '',
      license: parentLicense || 'CC-BY-SA-4.0',
    },
  })

  const acceptFile = useCallback((f: File) => {
    setFile(f)
  }, [])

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

  async function handleFormSubmit(data: FormData) {
    if (!file) return
    const result = await remixModel({
      parentUsername,
      parentSlug,
      file,
      name: data.name,
      description: data.description,
      license: data.license,
      builderUsername,
      token,
    })

    const responseData = result.data as Record<string, unknown> | undefined
    const url = responseData?.url as string | undefined
    let slug: string | undefined
    if (url) {
      const parts = url.split('/')
      slug = parts[parts.length - 1]
    }

    setSuccessMessage(copy.models.remixSuccess)

    if (slug) {
      await new Promise((r) => setTimeout(r, 800))
      router.push(ROUTES.modelDetail(builderUsername, slug))
    }
  }

  // License compatibility warning
  const isIncompatible =
    parentLicense &&
    !['CC0-1.0', 'CC-BY-4.0', 'CC-BY-SA-4.0', 'MIT', 'Apache-2.0'].includes(parentLicense)

  return (
    <div className="mx-auto w-full max-w-xl px-4 py-10 space-y-8">
      {/* Remix context header */}
      <div className="space-y-1">
        <p className="text-sm text-muted-foreground">
          {copy.models.remixTitle(parentName)}
        </p>
        <p className="text-xs text-muted-foreground">
          {copy.models.remixBy(parentUsername)}
        </p>
        <h1 className="text-2xl font-semibold tracking-tight">
          {copy.models.remixButton2}
        </h1>
      </div>

      {isIncompatible && (
        <div className="rounded-lg border border-yellow-500/30 bg-yellow-500/10 px-4 py-3 text-sm text-yellow-700 dark:text-yellow-300">
          {copy.models.licenseIncompatible(parentLicense)}
        </div>
      )}

      {successMessage && (
        <div className="rounded-lg border border-green-500/30 bg-green-500/10 px-4 py-3 text-sm text-green-600 dark:text-green-400">
          {successMessage}
        </div>
      )}

      {/* Drop zone */}
      {!file && (
        <>
          <div
            role="button"
            tabIndex={0}
            aria-label="Upload modified FCStd file"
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
              {dragActive ? copy.models.dropZoneActive : copy.models.remixDropZoneLabel}
            </p>
          </div>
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

      {/* Metadata form */}
      {file && (
        <form onSubmit={handleSubmit(handleFormSubmit)} className="space-y-5">
          {/* File info */}
          <div className="flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 text-sm">
            <UploadIcon className="size-4 shrink-0 text-muted-foreground" />
            <span className="flex-1 truncate text-foreground">{file.name}</span>
            <Badge variant="secondary">FCStd</Badge>
            <button
              type="button"
              onClick={() => setFile(null)}
              className="ml-1 rounded-sm p-0.5 text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              aria-label="Remove file"
            >
              <XIcon className="size-3" />
            </button>
          </div>

          {/* Name */}
          <div className="space-y-1.5">
            <Label htmlFor="remix-name">{copy.models.namePlaceholder}</Label>
            <Input
              id="remix-name"
              aria-invalid={!!errors.name}
              {...register('name')}
            />
            {errors.name && (
              <p className="text-sm text-destructive">{errors.name.message}</p>
            )}
          </div>

          {/* Description */}
          <div className="space-y-1.5">
            <Label htmlFor="remix-description">Description</Label>
            <Textarea
              id="remix-description"
              rows={3}
              placeholder={copy.models.descriptionPlaceholder}
              aria-invalid={!!errors.description}
              {...register('description')}
            />
            {errors.description && (
              <p className="text-sm text-destructive">{errors.description.message}</p>
            )}
          </div>

          {/* License */}
          <div className="space-y-1.5">
            <Label htmlFor="remix-license">{copy.models.licenseLabel}</Label>
            <Controller
              name="license"
              control={control}
              render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger
                    id="remix-license"
                    className="w-full"
                    aria-invalid={!!errors.license}
                  >
                    <SelectValue placeholder={copy.models.licensePlaceholder} />
                  </SelectTrigger>
                  <SelectContent>
                    {SPDX_COMMON.map((spdx) => (
                      <SelectItem key={spdx} value={spdx}>
                        {spdx}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            />
            {errors.license && (
              <p className="text-sm text-destructive">{errors.license.message}</p>
            )}
          </div>

          <Button type="submit" className="w-full" size="lg" disabled={isSubmitting}>
            {isSubmitting ? copy.models.remixPublishing : copy.models.remixButton2}
          </Button>
        </form>
      )}
    </div>
  )
}
