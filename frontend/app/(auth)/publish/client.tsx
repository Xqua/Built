// use client: file upload state, drag-and-drop handlers, FreeCAD viewer ref, snapshot capture
"use client"

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { XIcon } from 'lucide-react'
import { usePublishModel } from '@/lib/queries/models'
import type { GeoStats } from '@built/freecad-viewer'
import { FileDropzone } from '@/components/forms/models/file-dropzone'
import { ModelViewerPanel } from '@/components/forms/models/model-viewer-panel'
import { Stepper } from '@/components/ui/stepper'
import { CheckRow } from '@/components/ui/check-row'
import { Eyebrow } from '@/components/ui/eyebrow'
import { Button } from '@/components/ui/button'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { RadioGroup, RadioGroupCard } from '@/components/ui/radio-group'
// ARCH-5: deferred to M2 — Select composed inline; tightly coupled to form state
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { ROUTES, SPDX_COMMON } from '@/lib/constants'
import { copy } from '@/lib/copy'
import { cn } from '@/lib/utils'

// ---------------------------------------------------------------------------
// Schema
// ---------------------------------------------------------------------------
const schema = z.object({
  name: z.string().min(1, 'Name is required').max(200),
  description: z.string().max(5000).optional(),
  license: z.string().min(1, 'License is required'),
  version: z.string().max(50).optional(),
  hardware: z.string().max(2000).optional(),
  tolerance: z.string().max(200).optional(),
  visibility: z.enum(['public', 'unlisted', 'followers']),
  tags: z.string().optional(),
})

type FormData = z.infer<typeof schema>

function parseTags(raw: string): string[] {
  return raw.split(',').map((t) => t.trim()).filter(Boolean).slice(0, 8)
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} kB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------
interface Props {
  token: string
  username: string
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------
export function PublishClient({ token, username }: Props) {
  const router = useRouter()
  const [file, setFile] = useState<File | null>(null)
  const [thumbnailBlob, setThumbnailBlob] = useState<Blob | null>(null)
  const [geoStats, setGeoStats] = useState<GeoStats | null>(null)

  const { mutateAsync: publishModel } = usePublishModel()
  const [tagInput, setTagInput] = useState('')

  const format = file?.name.split('.').pop()?.toUpperCase() ?? 'FCSTD'

  const {
    register,
    handleSubmit,
    control,
    setValue,
    watch,
    formState: { errors, isSubmitting, isSubmitSuccessful },
  } = useForm<FormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: '',
      description: '',
      license: '',
      version: '',
      hardware: '',
      tolerance: '',
      visibility: 'public',
      tags: '',
    },
  })

  const rawTags = watch('tags') ?? ''
  const tags = parseTags(rawTags)
  const watchedName = watch('name')
  const watchedLicense = watch('license')
  const watchedVersion = watch('version')

  function addTag(value: string) {
    const next = parseTags(rawTags)
    if (next.length >= 8) return
    const trimmed = value.trim().replace(/,/g, '')
    if (!trimmed || next.includes(trimmed)) return
    setValue('tags', [...next, trimmed].join(','))
    setTagInput('')
  }

  function removeTag(tag: string) {
    setValue('tags', parseTags(rawTags).filter((t) => t !== tag).join(','))
  }

  function handleTagKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === ',' || e.key === 'Enter') {
      e.preventDefault()
      addTag(tagInput)
    } else if (e.key === 'Backspace' && tagInput === '' && tags.length > 0) {
      removeTag(tags[tags.length - 1])
    }
  }

  function acceptFile(f: File) {
    setFile(f)
    setThumbnailBlob(null)
    setValue('name', f.name.replace(/\.[^.]+$/, ''))
  }

  async function handleFormSubmit(data: FormData, isDraft = false) {
    if (!file) return
    const specs: Record<string, unknown> = {}
    if (geoStats) {
      specs['bbox_x_mm'] = geoStats.bbox.x
      specs['bbox_y_mm'] = geoStats.bbox.y
      specs['bbox_z_mm'] = geoStats.bbox.z
      specs['volume_cm3'] = geoStats.volume_cm3
    }
    if (data.hardware?.trim()) specs['hardware'] = data.hardware.trim()
    if (data.tolerance?.trim()) specs['tolerance'] = data.tolerance.trim()
    const result = await publishModel({
      name: data.name,
      description: data.description,
      license: data.license,
      tags: data.tags,
      file,
      token,
      username,
      thumbnail: thumbnailBlob ?? undefined,
      status: isDraft ? 'draft' : 'published',
      specs: Object.keys(specs).length > 0 ? specs : undefined,
    })
    const responseData = result as Record<string, unknown> | undefined
    const url = responseData?.url as string | undefined
    if (url) {
      const slug = url.split('/').pop()
      if (slug) {
        await new Promise((r) => setTimeout(r, 800))
        router.push(ROUTES.modelDetail(username, slug))
      }
    }
  }

  const stepperActive = file ? (isSubmitSuccessful ? 3 : 1) : 0
  const publishLabel = watchedVersion?.trim()
    ? `Publish ${watchedVersion.trim()}`
    : copy.models.publishButton
  const canPublish = !!file && !isSubmitting

  const preflight = [
    { state: file ? ('ok' as const) : ('warn' as const), text: file ? 'File added' : 'Add a file to publish', last: false },
    { state: watchedName ? ('ok' as const) : ('warn' as const), text: 'Title set', last: false },
    { state: watchedLicense ? ('ok' as const) : ('warn' as const), text: 'License selected', last: false },
    { state: 'info' as const, text: copy.publish.willSync, last: true },
  ]

  return (
    <>
      <div className="container-page pb-28">

        {/* ── Page header ──────────────────────────────────────────────── */}
        <div className="flex items-start justify-between py-8 border-b border-rule mb-8 gap-8">
          <div>
            <Eyebrow className="block mb-1">{copy.publish.eyebrow}</Eyebrow>
            <h1 className="text-hero">{copy.models.publishTitle}</h1>
            <p className="text-sm text-ink-3 mt-3 max-w-135 leading-relaxed">
              {copy.publish.subtitle}
            </p>
          </div>
          <Stepper
            steps={['Add file', 'Details', 'Preview', 'Publish']}
            active={stepperActive}
            className="shrink-0 pt-2"
          />
        </div>

        {/* ── Two-column grid ──────────────────────────────────────────── */}
        <div className="grid gap-10 items-start" style={{ gridTemplateColumns: '1fr 360px' }}>

          {/* LEFT — form ──────────────────────────────────────────────── */}
          <form id="publish-form" onSubmit={handleSubmit((d: FormData) => handleFormSubmit(d))}>

            <FileDropzone file={file} onAccept={acceptFile} className="mb-8" />

            {/* TITLE */}
            <Field
              label="Title"
              required
              id="publish-name"
              hint="Confident names age well."
            >
              <Input
                id="publish-name"
                placeholder={copy.models.namePlaceholder}
                aria-invalid={!!errors.name}
                className="text-base"
                {...register('name')}
              />
              {errors.name && <p className="text-xs text-oxide mt-1">{errors.name.message}</p>}
            </Field>

            {/* DESCRIPTION */}
            <Field
              label="Description"
              id="publish-description"
              hint="Markdown supported"
            >
              <Textarea
                id="publish-description"
                rows={5}
                placeholder={copy.models.descriptionPlaceholder}
                aria-invalid={!!errors.description}
                {...register('description')}
              />
              {errors.description && <p className="text-xs text-oxide mt-1">{errors.description.message}</p>}
            </Field>

            {/* LICENSE + VERSION */}
            <div className="grid grid-cols-2 gap-6">
              <Field
                label="License"
                id="publish-license"
                hint="SPDX identifier"
              >
                <Controller
                  name="license"
                  control={control}
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger id="publish-license" className="w-full" aria-invalid={!!errors.license}>
                        <SelectValue placeholder={copy.models.licensePlaceholder} />
                      </SelectTrigger>
                      <SelectContent>
                        {SPDX_COMMON.map((spdx) => (
                          <SelectItem key={spdx} value={spdx}>{spdx}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                {errors.license && <p className="text-xs text-oxide mt-1">{errors.license.message}</p>}
              </Field>

              <Field label="Version" id="publish-version" hint="SemVer-ish.">
                <Input
                  id="publish-version"
                  placeholder="v1.0.0"
                  {...register('version')}
                />
              </Field>
            </div>

            {/* TAGS */}
            <Field
              label="Tags"
              id="publish-tags"
              hint="Up to 8. Use existing tags when possible."
            >
              <input type="hidden" {...register('tags')} />
              <div
                className={cn(
                  'flex min-h-9 w-full flex-wrap gap-1.5 rounded border border-rule bg-transparent px-2.5 py-1.5 text-sm transition-colors focus-within:border-steel focus-within:ring-2 focus-within:ring-steel/30',
                )}
              >
                {tags.map((tag) => (
                  <span
                    key={tag}
                    className="inline-flex items-center gap-1 rounded bg-paper-2 px-2 py-0.5 text-xs font-medium text-ink"
                  >
                    {tag}
                    <button
                      type="button"
                      onClick={() => removeTag(tag)}
                      className="ml-0.5 rounded-sm opacity-60 hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      aria-label={`Remove tag ${tag}`}
                    >
                      <XIcon className="size-3" />
                    </button>
                  </span>
                ))}
                {tags.length < 8 && (
                  <input
                    id="publish-tags"
                    type="text"
                    value={tagInput}
                    placeholder={tags.length === 0 ? copy.models.tagsPlaceholder : ''}
                    className="min-w-24 flex-1 bg-transparent text-sm focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-steel placeholder:text-ink-3"
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={handleTagKeyDown}
                    onBlur={() => { if (tagInput.trim()) addTag(tagInput) }}
                  />
                )}
              </div>
            </Field>

            {/* HARDWARE / BILL OF MATERIALS */}
            <Field
              label="Hardware / bill of materials"
              id="publish-hardware"
              hint="Optional. Anything someone needs to gather before they print or mill."
            >
              <Textarea
                id="publish-hardware"
                rows={3}
                placeholder="4 × M5 × 12 mm flat-head screws"
                className="font-mono text-sm"
                {...register('hardware')}
              />
            </Field>

            {/* TOLERANCE & FITS */}
            <Field
              label="Tolerance & fits"
              id="publish-tolerance"
              hint="Optional. Key clearances or fit notes for the design."
            >
              <Input
                id="publish-tolerance"
                placeholder="±0.1 mm slot fit"
                className="font-mono"
                {...register('tolerance')}
              />
            </Field>

            {/* VISIBILITY */}
            <Field
              label="Visibility"
              hint="Syncs to connected servers that follow you or match your tags."
            >
              <Controller
                name="visibility"
                control={control}
                render={({ field }) => (
                  <RadioGroup
                    value={field.value}
                    onValueChange={field.onChange}
                    className="grid grid-cols-3 gap-3"
                  >
                    <RadioGroupCard
                      value="public"
                      title="Public"
                      description="Discoverable · syncs"
                    />
                    <RadioGroupCard
                      value="unlisted"
                      title="Unlisted"
                      description="Has a URL · won't sync"
                    />
                    <RadioGroupCard
                      value="followers"
                      title="Followers only"
                      description="Visible to followers only"
                    />
                  </RadioGroup>
                )}
              />
            </Field>

          </form>

          {/* RIGHT — sticky panel ─────────────────────────────────────── */}
          <div className="sticky top-8 flex flex-col gap-5">

            <ModelViewerPanel
              file={file}
              onSnapshot={(blob) => setThumbnailBlob(blob)}
              onStats={(stats) => setGeoStats(stats)}
            />

            {/* Computed specs — shown once geometry loads */}
            {geoStats && (
              <div>
                <Eyebrow className="block mb-2">Computed specs</Eyebrow>
                <div className="border border-rule rounded overflow-hidden">
                  <dl className="font-mono text-[12px]">
                    <div className="flex justify-between px-3 py-2 border-b border-rule-soft">
                      <dt className="text-ink-3 uppercase text-[10px] tracking-[0.06em]">Bounding</dt>
                      <dd className="text-ink tabular-nums">
                        {geoStats.bbox.x.toFixed(1)} × {geoStats.bbox.y.toFixed(1)} × {geoStats.bbox.z.toFixed(1)} mm
                      </dd>
                    </div>
                    <div className="flex justify-between px-3 py-2">
                      <dt className="text-ink-3 uppercase text-[10px] tracking-[0.06em]">Volume</dt>
                      <dd className="text-ink tabular-nums">{geoStats.volume_cm3.toFixed(2)} cm³</dd>
                    </div>
                  </dl>
                </div>
              </div>
            )}

            {/* Pre-flight checks */}
            <div>
              <Eyebrow className="block mb-2">Pre-flight checks</Eyebrow>
              <div className="border border-rule rounded">
                {preflight.map((item, i) => (
                  <CheckRow key={i} state={item.state} text={item.text} last={item.last} />
                ))}
              </div>
            </div>

          </div>

        </div>
      </div>

      {/* ── Fixed bottom action bar ─────────────────────────────────────── */}
      <div className="fixed bottom-0 inset-x-0 border-t border-rule bg-paper/95 backdrop-blur-sm z-10">
        <div className="container-page flex items-center gap-4 py-3">
          <span className="text-sm text-ink-3">
            {isSubmitSuccessful
              ? `✓ ${copy.models.publishSuccess}`
              : file && watchedName && watchedLicense
                ? copy.publish.allSet
                : copy.publish.fillRequired}
          </span>
          <div className="ml-auto flex items-center gap-2">
            <Button
              variant="secondary"
              type="button"
              onClick={() => {
                if (!file) return void router.back()
                void publishModel({
                  name: watch('name') || (file?.name.replace(/\.[^.]+$/, '') ?? ''),
                  description: watch('description'),
                  license: watch('license') || 'CC-BY-SA-4.0',
                  tags: watch('tags'),
                  file,
                  token,
                  username,
                  thumbnail: thumbnailBlob ?? undefined,
                  status: 'draft',
                })
              }}
            >
              {file ? 'Save draft' : 'Discard'}
            </Button>
            <Button
              type="submit"
              form="publish-form"
              disabled={!canPublish}
              onClick={handleSubmit((d: FormData) => handleFormSubmit(d))}
            >
              {isSubmitting ? copy.models.publishing : publishLabel}
            </Button>
          </div>
        </div>
      </div>
    </>
  )
}
